from typing import TYPE_CHECKING

from sqlalchemy import func
from sqlmodel import Session, col, select

from app.core.config import Settings
from app.core.database import create_db_engine
from app.core.dev_db import initialize_sqlite_dev_database, seed_dev_data
from app.domain.booking import BookingStatus
from app.models import (
    Booking,
    BookingMessage,
    DetranStatus,
    InstructorDocument,
    InstructorProfile,
    Review,
    StudentProfile,
    User,
    UserRole,
)
from app.services.document_storage import InMemoryDocumentStorage

if TYPE_CHECKING:
    from pathlib import Path


def test_seeded_instructor_ratings_match_the_seeded_reviews(db_session: Session) -> None:
    seed_dev_data(db_session)

    profiles = db_session.exec(select(InstructorProfile)).all()
    assert profiles
    for profile in profiles:
        average, count = db_session.exec(
            select(func.avg(Review.rating), func.count(col(Review.id))).where(
                col(Review.reviewed_id) == profile.user_id
            )
        ).one()
        assert profile.rating_count == count, profile.full_name
        assert profile.rating_avg == float(average or 0.0), profile.full_name


def test_seeding_twice_keeps_ratings_consistent(db_session: Session) -> None:
    seed_dev_data(db_session)
    seed_dev_data(db_session)

    total = db_session.exec(select(func.sum(InstructorProfile.rating_count))).one()
    instructor_ids = select(InstructorProfile.user_id)
    instructor_reviews = db_session.exec(
        select(func.count(col(Review.id))).where(col(Review.reviewed_id).in_(instructor_ids))
    ).one()
    assert total == instructor_reviews


def test_rich_tcc_seed_covers_all_statuses_messages_mutual_reviews_and_docs(
    db_session: Session,
) -> None:
    storage = InMemoryDocumentStorage()
    seed_dev_data(db_session, storage=storage)

    students = db_session.exec(select(StudentProfile)).all()
    approved = db_session.exec(
        select(InstructorProfile).where(
            col(InstructorProfile.detran_status) == DetranStatus.APROVADO
        )
    ).all()
    pending = db_session.exec(
        select(InstructorProfile).where(
            col(InstructorProfile.detran_status) == DetranStatus.PENDENTE
        )
    ).all()
    rejected = db_session.exec(
        select(InstructorProfile).where(
            col(InstructorProfile.detran_status) == DetranStatus.REJEITADO
        )
    ).all()
    assert len(students) >= 4
    assert len(approved) >= 6
    assert len(pending) >= 2
    assert len(rejected) >= 1

    # Pending instructors have real stored PDFs for Admin inspection
    pending_docs = db_session.exec(
        select(InstructorDocument).where(col(InstructorDocument.review_status) == "PENDENTE")
    ).all()
    assert len(pending_docs) == 2
    assert len(storage.objects) == 4
    for stored in storage.objects.values():
        assert stored.content.startswith(b"%PDF-1.4")

    # Every booking lifecycle state, chat messages, and mutual reviews (including student reviews)
    bookings = db_session.exec(select(Booking)).all()
    statuses = {b.status for b in bookings}
    assert statuses == {
        BookingStatus.PENDENTE.value,
        BookingStatus.CONFIRMADA.value,
        BookingStatus.REALIZADA.value,
        BookingStatus.CANCELADA.value,
    }
    assert len(db_session.exec(select(BookingMessage)).all()) >= 10
    student_ids = set(db_session.exec(select(col(StudentProfile.user_id))).all())
    student_reviews = db_session.exec(
        select(Review).where(col(Review.reviewed_id).in_(student_ids))
    ).all()
    assert len(student_reviews) >= 3


def test_initialize_sqlite_dev_database_persists_data_across_restarts(tmp_path: Path) -> None:
    db_path = tmp_path / "persistent_dev.db"
    settings = Settings(
        APP_ENV="development",
        DATABASE_URL=f"sqlite:///{db_path}",
        RESET_SQLITE_ON_STARTUP=False,
        SEED_DEV_DATA_ON_EMPTY=True,
        DOCUMENT_STORAGE="memory",
    )

    # First startup: DB is empty -> creates schema and seeds demo data
    initialize_sqlite_dev_database(settings)

    engine = create_db_engine(settings.database_url)
    try:
        with Session(engine) as session:
            seeded_student = session.exec(
                select(User).where(col(User.email) == "aluno@linkauto.com.br")
            ).first()
            assert seeded_student is not None
            session.add(
                User(
                    email="custom-local@linkauto.com.br",
                    password_hash="h",
                    roles=[UserRole.ALUNO.value],
                    is_active=True,
                )
            )
            session.commit()
    finally:
        engine.dispose()

    # Second startup with RESET_SQLITE_ON_STARTUP=False -> must NOT wipe local user
    initialize_sqlite_dev_database(settings)

    engine2 = create_db_engine(settings.database_url)
    try:
        with Session(engine2) as session:
            persisted = session.exec(
                select(User).where(col(User.email) == "custom-local@linkauto.com.br")
            ).first()
            assert persisted is not None
    finally:
        engine2.dispose()
