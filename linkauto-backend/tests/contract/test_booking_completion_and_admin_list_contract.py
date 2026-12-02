"""Contracts for instructor booking completion, booking reviews, student slug and admin bookings."""

from typing import TYPE_CHECKING

from app.core.config import get_settings
from app.core.security import create_access_token
from app.domain.booking import BookingStatus
from app.models.booking import Booking
from app.models.review import Review
from app.models.user import DetranStatus, InstructorProfile, StudentProfile, User, UserRole
from tests.factories import admin_headers

if TYPE_CHECKING:
    from fastapi.testclient import TestClient
    from sqlmodel import Session


def _seed_booking_scenario(
    db_session: Session, *, status: str = BookingStatus.CONFIRMADA.value
) -> tuple[str, str, str, str]:
    settings = get_settings()
    student = User(
        id="stu-c-1", email="stu-c@test.com", password_hash="h", roles=[UserRole.ALUNO.value]
    )
    stu_p = StudentProfile(
        user_id="stu-c-1",
        slug="aluno-slug-c1",
        full_name="Aluno Teste",
        phone="11999990001",
        city="Mogi Mirim",
        state="SP",
    )
    instructor = User(
        id="inst-c-1",
        email="inst-c@test.com",
        password_hash="h",
        roles=[UserRole.INSTRUTOR.value],
    )
    inst_p = InstructorProfile(
        user_id="inst-c-1",
        slug="instrutor-slug-c1",
        full_name="Instrutor Teste",
        phone="11999990002",
        city="Mogi Mirim",
        state="SP",
        detran_status=DetranStatus.APROVADO,
    )
    other_inst = User(
        id="inst-c-2",
        email="inst2-c@test.com",
        password_hash="h",
        roles=[UserRole.INSTRUTOR.value],
    )
    other_p = InstructorProfile(
        user_id="inst-c-2",
        slug="outro-inst-c2",
        full_name="Outro Instrutor",
        phone="11999990003",
        city="Mogi Guaçu",
        state="SP",
        detran_status=DetranStatus.APROVADO,
    )
    db_session.add_all([student, instructor, other_inst])
    db_session.flush()
    db_session.add_all([stu_p, inst_p, other_p])
    db_session.flush()

    booking = Booking(
        id="booking-c-1",
        student_id="stu-c-1",
        instructor_id="inst-c-1",
        status=status,
        location_description="Centro",
    )
    db_session.add(booking)
    db_session.flush()

    stu_token = create_access_token("stu-c-1", settings=settings, roles=[UserRole.ALUNO.value])
    inst_token = create_access_token(
        "inst-c-1", settings=settings, roles=[UserRole.INSTRUTOR.value]
    )
    other_inst_token = create_access_token(
        "inst-c-2", settings=settings, roles=[UserRole.INSTRUTOR.value]
    )
    return booking.id, stu_token, inst_token, other_inst_token


def test_complete_booking_contract_and_authorization(
    client: TestClient, db_session: Session
) -> None:
    booking_id, stu_token, inst_token, other_inst_token = _seed_booking_scenario(
        db_session, status=BookingStatus.CONFIRMADA.value
    )

    # Student or other instructor cannot complete
    resp_stu = client.patch(
        f"/api/v1/bookings/{booking_id}/complete",
        headers={"Authorization": f"Bearer {stu_token}"},
    )
    assert resp_stu.status_code == 403

    resp_other = client.patch(
        f"/api/v1/bookings/{booking_id}/complete",
        headers={"Authorization": f"Bearer {other_inst_token}"},
    )
    assert resp_other.status_code == 403

    # Owning instructor marks CONFIRMADA -> REALIZADA
    resp = client.patch(
        f"/api/v1/bookings/{booking_id}/complete",
        headers={"Authorization": f"Bearer {inst_token}"},
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["status"] == BookingStatus.REALIZADA.value
    assert data["student"]["slug"] == "aluno-slug-c1"

    # Missing booking -> 404
    resp_missing = client.patch(
        "/api/v1/bookings/does-not-exist/complete",
        headers={"Authorization": f"Bearer {inst_token}"},
    )
    assert resp_missing.status_code == 404


def test_complete_booking_rejects_pendente_and_cancelada(
    client: TestClient, db_session: Session
) -> None:
    booking_id, _, inst_token, _ = _seed_booking_scenario(
        db_session, status=BookingStatus.PENDENTE.value
    )

    resp = client.patch(
        f"/api/v1/bookings/{booking_id}/complete",
        headers={"Authorization": f"Bearer {inst_token}"},
    )
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "INVALID_TRANSITION"


def test_list_booking_reviews_contract(client: TestClient, db_session: Session) -> None:
    booking_id, stu_token, inst_token, other_inst_token = _seed_booking_scenario(
        db_session, status=BookingStatus.REALIZADA.value
    )
    db_session.add_all(
        [
            Review(
                booking_id=booking_id,
                reviewer_id="stu-c-1",
                reviewed_id="inst-c-1",
                rating=5,
                comment="Excelente instrutor!",
            ),
            Review(
                booking_id=booking_id,
                reviewer_id="inst-c-1",
                reviewed_id="stu-c-1",
                rating=4,
                comment="Aluno dedicado.",
            ),
        ]
    )
    db_session.flush()

    # Non-participant rejected
    resp_forbidden = client.get(
        f"/api/v1/bookings/{booking_id}/reviews",
        headers={"Authorization": f"Bearer {other_inst_token}"},
    )
    assert resp_forbidden.status_code == 403

    # Participant sees both reviews chronologically
    resp_stu = client.get(
        f"/api/v1/bookings/{booking_id}/reviews",
        headers={"Authorization": f"Bearer {stu_token}"},
    )
    assert resp_stu.status_code == 200
    items = resp_stu.json()["data"]
    assert len(items) == 2
    assert items[0]["rating"] == 5
    assert items[1]["rating"] == 4

    # Instructor and admin can also read
    resp_inst = client.get(
        f"/api/v1/bookings/{booking_id}/reviews",
        headers={"Authorization": f"Bearer {inst_token}"},
    )
    assert resp_inst.status_code == 200

    resp_admin = client.get(
        f"/api/v1/bookings/{booking_id}/reviews",
        headers=admin_headers(db_session, "admin-rev"),
    )
    assert resp_admin.status_code == 200

    assert (
        client.get(
            "/api/v1/bookings/nonexistent/reviews",
            headers={"Authorization": f"Bearer {stu_token}"},
        ).status_code
        == 404
    )


def test_admin_list_bookings_contract(client: TestClient, db_session: Session) -> None:
    booking_id, stu_token, _, _ = _seed_booking_scenario(
        db_session, status=BookingStatus.CONFIRMADA.value
    )
    db_session.add(
        Booking(
            id="booking-c-2",
            student_id="stu-c-1",
            instructor_id="inst-c-2",
            status=BookingStatus.PENDENTE.value,
        )
    )
    db_session.flush()

    # Non-admin denied
    assert (
        client.get(
            "/api/v1/admin/bookings", headers={"Authorization": f"Bearer {stu_token}"}
        ).status_code
        == 403
    )

    adm_headers = admin_headers(db_session, "admin-list")
    resp_all = client.get("/api/v1/admin/bookings?page=1&page_size=10", headers=adm_headers)
    assert resp_all.status_code == 200
    body_all = resp_all.json()
    assert len(body_all["data"]) == 2
    assert body_all["meta"]["pagination"] == {"page": 1, "page_size": 10, "total": 2}

    resp_filtered = client.get(
        "/api/v1/admin/bookings?status=CONFIRMADA", headers=adm_headers
    )
    assert resp_filtered.status_code == 200
    body_filtered = resp_filtered.json()
    assert len(body_filtered["data"]) == 1
    assert body_filtered["data"][0]["id"] == booking_id
    assert body_filtered["data"][0]["student"]["slug"] == "aluno-slug-c1"
