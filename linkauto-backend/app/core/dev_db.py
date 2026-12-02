"""Local development database bootstrap, CLI seed/reset and demo data seeding."""

from __future__ import annotations

import argparse
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import TYPE_CHECKING, Any

from sqlalchemy.engine import make_url
from sqlmodel import Session, col, select

from app.core.config import get_settings
from app.core.database import create_db_engine
from app.core.security import hash_password
from app.domain.booking import MIN_SLOTS_PER_BOOKING
from app.models import (
    Base,
    Booking,
    BookingMessage,
    BookingSlot,
    CancelledBy,
    DetranStatus,
    InstructorDocument,
    InstructorProfile,
    LicenseType,
    Review,
    Slot,
    SlotStatus,
    StudentProfile,
    User,
    UserRole,
)
from app.services.document_storage import (
    DocumentStorage,
    LocalDocumentStorage,
    build_document_storage,
    build_object_key,
)
from app.services.review_service import refresh_instructor_rating

if TYPE_CHECKING:
    from app.core.config import Settings

DEV_PASSWORD = "password123"  # noqa: S105 - well-known credentials for local development only
STUDENT_SLUG = "gabriel-silva-mogi-mirim-1a2b"
SLOT_DAYS = 7

DEV_STUDENTS: list[tuple[str, dict[str, Any]]] = [
    (
        "aluno@linkauto.com.br",
        {
            "slug": STUDENT_SLUG,
            "full_name": "Gabriel Silva",
            "phone": "19999998888",
            "city": "Mogi Mirim",
            "state": "SP",
            "license_type": LicenseType.EM_PROCESSO,
        },
    ),
    (
        "mariana@linkauto.com.br",
        {
            "slug": "mariana-oliveira-mogi-guacu-2b3c",
            "full_name": "Mariana Oliveira",
            "phone": "19999998801",
            "city": "Mogi Guaçu",
            "state": "SP",
            "license_type": LicenseType.B,
        },
    ),
    (
        "lucas@linkauto.com.br",
        {
            "slug": "lucas-ferreira-mogi-mirim-3c4d",
            "full_name": "Lucas Ferreira",
            "phone": "19999998802",
            "city": "Mogi Mirim",
            "state": "SP",
            "license_type": LicenseType.EM_PROCESSO,
        },
    ),
    (
        "beatriz@linkauto.com.br",
        {
            "slug": "beatriz-santos-itapira-4d5e",
            "full_name": "Beatriz Santos",
            "phone": "19999998803",
            "city": "Itapira",
            "state": "SP",
            "license_type": LicenseType.A,
        },
    ),
]

# (email, profile fields, daily slot hours)
DEV_INSTRUCTORS: list[tuple[str, dict[str, Any], list[int]]] = [
    (
        "camila@linkauto.com.br",
        {
            "slug": "camila-rocha-mogi-mirim-8f2a",
            "full_name": "Camila Rocha",
            "phone": "19999997777",
            "city": "Mogi Mirim",
            "bio": (
                "Instrutora credenciada pelo DETRAN focada em alunos com medo de dirigir e "
                "recém-habilitados. Aulas práticas com paciência e didática moderna."
            ),
            "specialties": ["Carro", "Medo de Dirigir"],
            "price_per_hour": Decimal("70.00"),
            "action_radius_km": 15,
            "latitude": -22.4319,
            "longitude": -46.9578,
        },
        [8, 9, 10, 11, 14, 15, 16],
    ),
    (
        "rafael@linkauto.com.br",
        {
            "slug": "rafael-mendes-mogi-guacu-3c1d",
            "full_name": "Rafael Mendes",
            "phone": "19999996666",
            "city": "Mogi Guaçu",
            "bio": (
                "Especialista em categorias A e B. Foco em direção defensiva e preparação "
                "completa para exame prático do DETRAN."
            ),
            "specialties": ["Carro", "Moto"],
            "price_per_hour": Decimal("65.00"),
            "action_radius_km": 10,
            "latitude": -22.3708,
            "longitude": -46.9428,
        },
        [9, 10, 11, 13, 14, 15],
    ),
    (
        "fernanda@linkauto.com.br",
        {
            "slug": "fernanda-siqueira-estiva-gerbi-9e4b",
            "full_name": "Fernanda Siqueira",
            "phone": "19999995555",
            "city": "Estiva Gerbi",
            "bio": (
                "Habilitada para aulas práticas PCD com veículo adaptado. Didática inclusiva e "
                "focada na autonomia do condutor."
            ),
            "specialties": ["Habilitação PCD"],
            "price_per_hour": Decimal("80.00"),
            "action_radius_km": 20,
            "latitude": -22.2842,
            "longitude": -46.9692,
        },
        [10, 11, 14, 15, 16, 17],
    ),
    (
        "marcos@linkauto.com.br",
        {
            "slug": "marcos-andrade-mogi-mirim-5e6f",
            "full_name": "Marcos Andrade",
            "phone": "19999994444",
            "city": "Mogi Mirim",
            "bio": (
                "12 anos de experiência preparando candidatos para o exame prático de Mogi Mirim. "
                "Metodologia objetiva para baliza e controle de embreagem."
            ),
            "specialties": ["Carro", "Baliza", "Exame Prático"],
            "price_per_hour": Decimal("75.00"),
            "action_radius_km": 12,
            "latitude": -22.4250,
            "longitude": -46.9520,
        },
        [8, 9, 10, 14, 15, 16],
    ),
    (
        "juliana@linkauto.com.br",
        {
            "slug": "juliana-costa-mogi-guacu-6f7a",
            "full_name": "Juliana Costa",
            "phone": "19999993333",
            "city": "Mogi Guaçu",
            "bio": (
                "Treinamento personalizado em rodovias (SP-340), vias rápidas e direção defensiva "
                "para condutores já habilitados que querem retomar o volante."
            ),
            "specialties": ["Carro", "Rodovias", "Direção Defensiva"],
            "price_per_hour": Decimal("85.00"),
            "action_radius_km": 18,
            "latitude": -22.3680,
            "longitude": -46.9480,
        },
        [9, 10, 14, 15, 16, 17],
    ),
    (
        "rodrigo@linkauto.com.br",
        {
            "slug": "rodrigo-alves-itapira-7a8b",
            "full_name": "Rodrigo Alves",
            "phone": "19999992222",
            "city": "Itapira",
            "bio": (
                "Instrutor credenciado categorias A e B atendendo Itapira e região. Aulas de moto "
                "em pista e direção urbana segura."
            ),
            "specialties": ["Moto", "Carro"],
            "price_per_hour": Decimal("68.00"),
            "action_radius_km": 15,
            "latitude": -22.4361,
            "longitude": -46.8222,
        },
        [8, 9, 13, 14, 15, 16],
    ),
]

DEV_PENDING_INSTRUCTORS: list[tuple[str, dict[str, Any]]] = [
    (
        "carlos.pendente@linkauto.com.br",
        {
            "slug": "carlos-lima-mogi-mirim-8b9c",
            "full_name": "Carlos Eduardo Lima",
            "phone": "19999991111",
            "city": "Mogi Mirim",
            "bio": (
                "Instrutor autônomo recém-credenciado aguardando validação documental pela equipe "
                "LinkAuto."
            ),
            "specialties": ["Carro", "Baliza"],
            "price_per_hour": Decimal("72.00"),
            "action_radius_km": 12,
            "latitude": -22.4335,
            "longitude": -46.9551,
        },
    ),
    (
        "patricia.pendente@linkauto.com.br",
        {
            "slug": "patricia-nogueira-mogi-guacu-9c0d",
            "full_name": "Patrícia Nogueira",
            "phone": "19999991122",
            "city": "Mogi Guaçu",
            "bio": (
                "Psicopedagoga e instrutora credenciada especializada em superação da amaxofobia e "
                "aulas de reciclagem."
            ),
            "specialties": ["Medo de Dirigir", "Reciclagem"],
            "price_per_hour": Decimal("78.00"),
            "action_radius_km": 15,
            "latitude": -22.3720,
            "longitude": -46.9410,
        },
    ),
]

DEV_REJECTED_INSTRUCTORS: list[tuple[str, dict[str, Any], str]] = [
    (
        "andre.rejeitado@linkauto.com.br",
        {
            "slug": "andre-souza-estiva-gerbi-0d1e",
            "full_name": "André Souza",
            "phone": "19999990001",
            "city": "Estiva Gerbi",
            "bio": "Instrutor em processo de regularização da credencial DETRAN-SP.",
            "specialties": ["Carro"],
            "price_per_hour": Decimal("60.00"),
            "action_radius_km": 10,
            "latitude": -22.2860,
            "longitude": -46.9680,
        },
        "Credencial DETRAN vencida; envie o documento atualizado para nova análise.",
    ),
]


def _sqlite_file_from_url(database_url: str) -> Path | None:
    url = make_url(database_url)
    if not url.drivername.startswith("sqlite"):
        return None

    database = url.database
    if not database or database == ":memory:":
        return None

    sqlite_path = Path(database)
    if not sqlite_path.is_absolute():
        sqlite_path = Path.cwd() / sqlite_path

    return sqlite_path


def _demo_pdf_bytes(title: str) -> bytes:
    """Build a tiny, valid PDF 1.4 document with readable text for admin inspection."""
    safe = title.replace("(", "[").replace(")", "]")
    stream = f"BT /F1 14 Tf 40 720 Td ({safe}) Tj ET".encode("latin-1", "replace")
    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        (
            b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n"
        ),
        (
            b"4 0 obj << /Length "
            + str(len(stream)).encode()
            + b" >>\nstream\n"
            + stream
            + b"\nendstream endobj\n"
        ),
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]
    body = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = []
    for obj in objects:
        offsets.append(len(body))
        body.extend(obj)
    xref_pos = len(body)
    body.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        body.extend(f"{offset:010d} 00000 n \n".encode())
    trailer = (
        f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_pos}\n%%EOF\n"
    )
    body.extend(trailer.encode())
    return bytes(body)


def _upsert_user(session: Session, email: str, role: UserRole) -> tuple[User, bool]:
    """Return the dev user with this email, creating it if needed (and whether it was created)."""
    user = session.exec(select(User).where(col(User.email) == email)).first()
    if user:
        return user, False
    user = User(
        email=email, password_hash=hash_password(DEV_PASSWORD), roles=[role.value], is_active=True
    )
    session.add(user)
    session.flush()
    return user, True


def _reset_credentials(user: User, role: UserRole) -> None:
    user.password_hash = hash_password(DEV_PASSWORD)
    user.roles = [role.value]
    user.is_active = True


def _seed_admin(session: Session) -> User:
    admin, created = _upsert_user(session, "admin@linkauto.com.br", UserRole.ADMIN)
    if not created:
        _reset_credentials(admin, UserRole.ADMIN)
    session.flush()
    return admin


def _seed_student(session: Session, email: str, profile: dict[str, Any]) -> User:
    student, created = _upsert_user(session, email, UserRole.ALUNO)
    if created:
        session.add(StudentProfile(user_id=student.id, **profile))
    else:
        _reset_credentials(student, UserRole.ALUNO)
        if student.student_profile and not student.student_profile.slug:
            student.student_profile.slug = profile["slug"]
    return student


def _seed_instructor(
    session: Session, email: str, profile: dict[str, Any], *, detran_status: DetranStatus
) -> User:
    instructor, created = _upsert_user(session, email, UserRole.INSTRUTOR)
    if created:
        session.add(
            InstructorProfile(
                user_id=instructor.id,
                state="SP",
                detran_status=detran_status,
                is_active=True,
                **profile,
            )
        )
    elif instructor.instructor_profile and not instructor.instructor_profile.slug:
        instructor.instructor_profile.slug = profile["slug"]
    return instructor


def _seed_pending_documents(
    session: Session,
    instructor: User,
    full_name: str,
    now: datetime,
    storage: DocumentStorage | None,
) -> None:
    existing = session.exec(
        select(InstructorDocument).where(col(InstructorDocument.instructor_id) == instructor.id)
    ).first()
    if existing is not None:
        return

    detran_key = build_object_key(instructor.id, "detran-credential", "application/pdf")
    criminal_key = build_object_key(instructor.id, "criminal-record", "application/pdf")

    if storage is not None:
        storage.put(
            detran_key,
            _demo_pdf_bytes(f"LinkAuto Demo - Credencial DETRAN - {full_name}"),
            content_type="application/pdf",
            original_filename="credencial-detran-demo.pdf",
        )
        storage.put(
            criminal_key,
            _demo_pdf_bytes(f"LinkAuto Demo - Certidao Negativa - {full_name}"),
            content_type="application/pdf",
            original_filename="certidao-negativa-demo.pdf",
        )

    session.add(
        InstructorDocument(
            instructor_id=instructor.id,
            detran_credential_url=detran_key,
            criminal_record_url=criminal_key,
            uploaded_at=now - timedelta(hours=3),
            review_status="PENDENTE",
        )
    )


def _seed_rejected_document(
    session: Session, instructor: User, admin: User, reason: str, now: datetime
) -> None:
    existing = session.exec(
        select(InstructorDocument).where(col(InstructorDocument.instructor_id) == instructor.id)
    ).first()
    if existing is not None:
        return
    session.add(
        InstructorDocument(
            instructor_id=instructor.id,
            reviewed_by=admin.id,
            detran_credential_url=None,
            criminal_record_url=None,
            uploaded_at=now - timedelta(days=2),
            reviewed_at=now - timedelta(days=1),
            review_status="REJEITADO",
            review_reason=reason,
        )
    )


def _add_slots(session: Session, instructor_id: str, now: datetime, hours: list[int]) -> None:
    for day in range(SLOT_DAYS):
        base_date = now + timedelta(days=day)
        for hour in hours:
            start = base_date.replace(hour=hour)
            if start <= datetime.now(UTC):
                continue
            session.add(
                Slot(
                    instructor_id=instructor_id,
                    starts_at=start,
                    ends_at=start + timedelta(hours=1),
                    status=SlotStatus.DISPONIVEL.value,
                )
            )


def _create_past_slots(
    session: Session,
    instructor_id: str,
    day_ref: datetime,
    hours: tuple[int, ...],
    *,
    status: str = SlotStatus.RESERVADO.value,
) -> list[Slot]:
    slots = [
        Slot(
            instructor_id=instructor_id,
            starts_at=day_ref.replace(hour=hour),
            ends_at=day_ref.replace(hour=hour + 1),
            status=status,
        )
        for hour in hours
    ]
    session.add_all(slots)
    session.flush()
    return slots


def _find_future_slots(
    session: Session, instructor_id: str, target_day: datetime, hours: tuple[int, int]
) -> list[Slot]:
    start_window = target_day.replace(hour=hours[0])
    end_window = target_day.replace(hour=hours[-1] + 1)
    return list(
        session.exec(
            select(Slot)
            .where(
                col(Slot.instructor_id) == instructor_id,
                col(Slot.status) == SlotStatus.DISPONIVEL.value,
                col(Slot.starts_at) >= start_window,
                col(Slot.ends_at) <= end_window,
            )
            .order_by(col(Slot.starts_at).asc())
        ).all()
    )


def _add_booking(
    session: Session,
    slots: list[Slot],
    booking: Booking,
    *,
    release_slots: bool = False,
    released_at: datetime | None = None,
) -> Booking:
    if not release_slots:
        for slot in slots:
            slot.status = SlotStatus.RESERVADO.value
    session.add(booking)
    session.flush()
    session.add_all(
        BookingSlot(
            booking_id=booking.id,
            slot_id=slot.id,
            released_at=released_at if release_slots else None,
        )
        for slot in slots
    )
    return booking


def _add_messages(
    session: Session, booking_id: str, items: list[tuple[str, str, datetime]]
) -> None:
    for sender_id, content, created_at in items:
        msg = BookingMessage(booking_id=booking_id, sender_id=sender_id, content=content)
        msg.created_at = created_at
        msg.updated_at = created_at
        session.add(msg)


def _seed_bookings_and_interactions(
    session: Session,
    students: dict[str, User],
    instructors: dict[str, User],
    now: datetime,
) -> None:
    if session.exec(select(col(Booking.id))).first() is not None:
        return

    gabriel = students["aluno@linkauto.com.br"]
    mariana = students["mariana@linkauto.com.br"]
    lucas = students["lucas@linkauto.com.br"]
    beatriz = students["beatriz@linkauto.com.br"]

    camila = instructors["camila@linkauto.com.br"]
    rafael = instructors["rafael@linkauto.com.br"]
    fernanda = instructors["fernanda@linkauto.com.br"]
    marcos = instructors["marcos@linkauto.com.br"]
    juliana = instructors["juliana@linkauto.com.br"]
    rodrigo = instructors["rodrigo@linkauto.com.br"]

    # 1. PENDENTE bookings (future slots)
    for student, instr, day_offset, hours, loc, lat, lon in [
        (gabriel, rafael, 1, (9, 10), "Próximo à Rodoviária de Mogi Guaçu", -22.3712, -46.9430),
        (lucas, camila, 2, (14, 15), "Praça Rui Barbosa, Centro - Mogi Mirim", -22.4310, -46.9585),
    ]:
        slots = _find_future_slots(session, instr.id, now + timedelta(days=day_offset), hours)
        if len(slots) >= MIN_SLOTS_PER_BOOKING:
            _add_booking(
                session,
                slots[:MIN_SLOTS_PER_BOOKING],
                Booking(
                    student_id=student.id,
                    instructor_id=instr.id,
                    status="PENDENTE",
                    location_description=loc,
                    latitude=Decimal(str(lat)),
                    longitude=Decimal(str(lon)),
                ),
            )

    # 2. CONFIRMADA future bookings with active RF09 async message threads
    future_camila_slots = _find_future_slots(session, camila.id, now + timedelta(days=1), (14, 15))
    if len(future_camila_slots) >= MIN_SLOTS_PER_BOOKING:
        confirmed_camila = _add_booking(
            session,
            future_camila_slots[:MIN_SLOTS_PER_BOOKING],
            Booking(
                student_id=gabriel.id,
                instructor_id=camila.id,
                status="CONFIRMADA",
                confirmed_at=now - timedelta(hours=12),
                location_description="Estacionamento do Parque Lavapés, Mogi Mirim",
                latitude=Decimal("-22.4342"),
                longitude=Decimal("-46.9621"),
            ),
        )
        _add_messages(
            session,
            confirmed_camila.id,
            [
                (
                    gabriel.id,
                    (
                        "Olá Camila! Gostaria de focar em baliza e controle de embreagem em "
                        "subidas nessa aula."
                    ),
                    now - timedelta(hours=10),
                ),
                (
                    camila.id,
                    (
                        "Combinado, Gabriel! Vamos iniciar na rua lateral do Parque Lavapés que "
                        "tem bom aclive e fluxo tranquilo."
                    ),
                    now - timedelta(hours=8),
                ),
                (
                    gabriel.id,
                    "Perfeito, estarei lá 10 minutos antes. Obrigado!",
                    now - timedelta(hours=6),
                ),
            ],
        )

    future_marcos_slots = _find_future_slots(session, marcos.id, now + timedelta(days=2), (9, 10))
    if len(future_marcos_slots) >= MIN_SLOTS_PER_BOOKING:
        confirmed_marcos = _add_booking(
            session,
            future_marcos_slots[:MIN_SLOTS_PER_BOOKING],
            Booking(
                student_id=mariana.id,
                instructor_id=marcos.id,
                status="CONFIRMADA",
                confirmed_at=now - timedelta(hours=18),
                location_description="Av. 22 de Outubro, próximo ao supermercado - Mogi Mirim",
                latitude=Decimal("-22.4260"),
                longitude=Decimal("-46.9502"),
            ),
        )
        _add_messages(
            session,
            confirmed_marcos.id,
            [
                (
                    mariana.id,
                    (
                        "Bom dia Marcos! Tenho receio de estacionar entre dois carros em "
                        "vaga paralela."
                    ),
                    now - timedelta(hours=15),
                ),
                (
                    marcos.id,
                    (
                        "Tranquilo Mariana, levo cones de referência e treinamos o passo a passo "
                        "sem pressão."
                    ),
                    now - timedelta(hours=14),
                ),
            ],
        )

    # 3. CONFIRMADA past bookings ready for live completion in thesis defense
    for student, instr, hours, loc, lat, lon, msgs in [
        (
            gabriel,
            marcos,
            (14, 15),
            "Área de Baliza - Jardim Planalto, Mogi Mirim",
            -22.4215,
            -46.9490,
            [
                (gabriel.id, "Cheguei ao ponto de encontro!", now - timedelta(days=1, hours=2)),
                (
                    marcos.id,
                    "Já estou estacionado na esquina com o carro identificado.",
                    now - timedelta(days=1, hours=1, minutes=55),
                ),
            ],
        ),
        (
            lucas,
            juliana,
            (9, 10),
            "Acesso SP-340, Jardim Camargo - Mogi Guaçu",
            -22.3735,
            -46.9445,
            [
                (
                    lucas.id,
                    "Tudo certo para nossa aula prática de hoje às 9h.",
                    now - timedelta(days=1, hours=4),
                ),
                (juliana.id, "Confirmado! Até já.", now - timedelta(days=1, hours=3)),
            ],
        ),
    ]:
        past_slots = _create_past_slots(session, instr.id, now - timedelta(days=1), hours)
        ready_booking = _add_booking(
            session,
            past_slots,
            Booking(
                student_id=student.id,
                instructor_id=instr.id,
                status="CONFIRMADA",
                confirmed_at=now - timedelta(days=2),
                location_description=loc,
                latitude=Decimal(str(lat)),
                longitude=Decimal(str(lon)),
            ),
        )
        _add_messages(session, ready_booking.id, msgs)

    # 4. REALIZADA awaiting mutual reviews (ready for live evaluation)
    past_camila = _create_past_slots(session, camila.id, now - timedelta(days=2), (10, 11))
    done_awaiting_both = _add_booking(
        session,
        past_camila,
        Booking(
            student_id=gabriel.id,
            instructor_id=camila.id,
            status="REALIZADA",
            confirmed_at=now - timedelta(days=3),
            location_description="Centro de Mogi Mirim - Treino de Conversões",
            latitude=Decimal("-22.4319"),
            longitude=Decimal("-46.9578"),
        ),
    )
    _add_messages(
        session,
        done_awaiting_both.id,
        [
            (
                gabriel.id,
                "Obrigado pela paciência nas primeiras conversões à esquerda!",
                now - timedelta(days=2, hours=1),
            ),
            (camila.id, "Você evoluiu muito rápido, parabéns pelo foco!", now - timedelta(days=2)),
        ],
    )

    past_juliana = _create_past_slots(session, juliana.id, now - timedelta(days=3), (14, 15))
    done_awaiting_student = _add_booking(
        session,
        past_juliana,
        Booking(
            student_id=mariana.id,
            instructor_id=juliana.id,
            status="REALIZADA",
            confirmed_at=now - timedelta(days=4),
            location_description="Rodovia SP-340 - Retorno Mogi Guaçu",
            latitude=Decimal("-22.3680"),
            longitude=Decimal("-46.9480"),
        ),
    )
    _add_messages(
        session,
        done_awaiting_student.id,
        [
            (mariana.id, "Primeira vez que peguei rodovia sem ansiedade!", now - timedelta(days=3)),
        ],
    )
    session.add(
        Review(
            booking_id=done_awaiting_student.id,
            reviewer_id=juliana.id,
            reviewed_id=mariana.id,
            rating=5,
            comment="Mariana manteve ótima postura preventiva e tranquilidade nas ultrapassagens.",
        )
    )

    # 5. REALIZADA with complete mutual reviews + historical messages
    completed_scenarios = [
        (
            gabriel,
            fernanda,
            2,
            (14, 15),
            "Centro de Estiva Gerbi",
            -22.2845,
            -46.9695,
            5,
            "Fernanda é excelente! Muito paciente e didática. O carro adaptado para PCD é ótimo.",
            5,
            "Gabriel é muito atento às sinalizações e aprende com rapidez.",
            [
                (
                    gabriel.id,
                    "Qual modelo de adaptação vamos utilizar hoje?",
                    now - timedelta(days=3),
                ),
                (
                    fernanda.id,
                    "Câmbio automático com pomo giratório e comandos no volante.",
                    now - timedelta(days=2, hours=22),
                ),
            ],
        ),
        (
            lucas,
            rafael,
            3,
            (9, 10),
            "Boulevard Mogi Guaçu",
            -22.3708,
            -46.9428,
            5,
            "Rafael explica as regras do exame com clareza impressionante.",
            4,
            "Bom controle de direção, apenas reforçar observação nos retrovisores.",
            [
                (
                    lucas.id,
                    "Vamos simular o percurso completo da prova?",
                    now - timedelta(days=4),
                ),
                (
                    rafael.id,
                    "Sim! Faremos duas voltas completas com checklist.",
                    now - timedelta(days=3, hours=20),
                ),
            ],
        ),
        (
            beatriz,
            rodrigo,
            4,
            (13, 14),
            "Parque Santa Fé, Itapira",
            -22.4361,
            -46.8222,
            5,
            "Rodrigo passa muita segurança nos treinos de prancha e slalom de moto.",
            5,
            "Aluna dedicada e equilibrada em todas as manobras de baixa velocidade.",
            [
                (
                    beatriz.id,
                    "Preciso levar capacete próprio ou vocês fornecem?",
                    now - timedelta(days=5),
                ),
                (
                    rodrigo.id,
                    "Pode trazer o seu se preferir, mas tenho higienizados no local.",
                    now - timedelta(days=4, hours=21),
                ),
            ],
        ),
    ]
    for (
        student,
        instr,
        days_ago,
        hours,
        loc,
        lat,
        lon,
        stu_rating,
        stu_comment,
        instr_rating,
        instr_comment,
        msgs,
    ) in completed_scenarios:
        slots = _create_past_slots(session, instr.id, now - timedelta(days=days_ago), hours)
        done = _add_booking(
            session,
            slots,
            Booking(
                student_id=student.id,
                instructor_id=instr.id,
                status="REALIZADA",
                confirmed_at=now - timedelta(days=days_ago + 1),
                location_description=loc,
                latitude=Decimal(str(lat)),
                longitude=Decimal(str(lon)),
            ),
        )
        _add_messages(session, done.id, msgs)
        session.add_all(
            [
                Review(
                    booking_id=done.id,
                    reviewer_id=student.id,
                    reviewed_id=instr.id,
                    rating=stu_rating,
                    comment=stu_comment,
                ),
                Review(
                    booking_id=done.id,
                    reviewer_id=instr.id,
                    reviewed_id=student.id,
                    rating=instr_rating,
                    comment=instr_comment,
                ),
            ]
        )

    # 6. CANCELADA booking (historical, slots released)
    cancelled_at = now - timedelta(days=4, hours=12)
    cancelled_slots = _create_past_slots(
        session,
        rafael.id,
        now - timedelta(days=4),
        (10, 11),
        status=SlotStatus.DISPONIVEL.value,
    )
    _add_booking(
        session,
        cancelled_slots,
        Booking(
            student_id=mariana.id,
            instructor_id=rafael.id,
            status="CANCELADA",
            cancelled_at=cancelled_at,
            cancelled_by=CancelledBy.ALUNO.value,
            cancellation_reason="Imprevisto pessoal com mais de 24h de antecedência",
            location_description="Av. dos Trabalhadores, Mogi Guaçu",
            latitude=Decimal("-22.3710"),
            longitude=Decimal("-46.9420"),
        ),
        release_slots=True,
        released_at=cancelled_at,
    )


def seed_dev_data(session: Session, *, storage: DocumentStorage | None = None) -> None:
    """Seed (idempotently) rich TCC demo users, documents, slots, bookings, chats and reviews."""
    now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
    admin = _seed_admin(session)

    students = {
        email: _seed_student(session, email, profile) for email, profile in DEV_STUDENTS
    }

    approved_instructors: dict[str, User] = {}
    approved_with_hours: list[tuple[User, list[int]]] = []
    for email, profile, hours in DEV_INSTRUCTORS:
        instr = _seed_instructor(session, email, profile, detran_status=DetranStatus.APROVADO)
        approved_instructors[email] = instr
        approved_with_hours.append((instr, hours))

    pending_instructors: list[tuple[User, str]] = []
    for email, profile in DEV_PENDING_INSTRUCTORS:
        instr = _seed_instructor(session, email, profile, detran_status=DetranStatus.PENDENTE)
        pending_instructors.append((instr, str(profile["full_name"])))

    rejected_instructors: list[tuple[User, str]] = []
    for email, profile, reason in DEV_REJECTED_INSTRUCTORS:
        instr = _seed_instructor(session, email, profile, detran_status=DetranStatus.REJEITADO)
        rejected_instructors.append((instr, reason))

    session.flush()

    for instr, full_name in pending_instructors:
        _seed_pending_documents(session, instr, full_name, now, storage)
    for instr, reason in rejected_instructors:
        _seed_rejected_document(session, instr, admin, reason, now)
    session.flush()

    for instr, hours in approved_with_hours:
        if not session.exec(select(Slot.id).where(col(Slot.instructor_id) == instr.id)).first():
            _add_slots(session, instr.id, now, hours)
    session.flush()

    _seed_bookings_and_interactions(session, students, approved_instructors, now)
    session.flush()

    # Cached ratings always come from the seeded reviews on REALIZADA bookings
    for instr, _ in approved_with_hours:
        refresh_instructor_rating(session, instr.id)

    session.commit()


def _dev_document_storage(settings: Settings) -> DocumentStorage | None:
    storage = build_document_storage(settings)
    return storage if isinstance(storage, LocalDocumentStorage) else None


def initialize_sqlite_dev_database(settings: Settings) -> None:
    """Create (and optionally reset/seed) the SQLite database in development.

    No-op outside ``APP_ENV=development`` or for non-file SQLite URLs. Existing data is preserved
    across restarts unless ``RESET_SQLITE_ON_STARTUP=true`` is explicitly configured. When
    ``SEED_DEV_DATA_ON_EMPTY=true``, an empty database is populated with demo data on first boot.
    """
    if settings.app_env.lower() != "development":
        return

    sqlite_file = _sqlite_file_from_url(settings.database_url)
    if sqlite_file is None:
        return

    sqlite_file.parent.mkdir(parents=True, exist_ok=True)

    if settings.reset_sqlite_on_startup and sqlite_file.exists():
        sqlite_file.unlink()

    engine = create_db_engine(settings.database_url)
    try:
        Base.metadata.create_all(bind=engine)
        with Session(engine) as session:
            is_empty = session.exec(select(col(User.id))).first() is None
            if settings.reset_sqlite_on_startup or (settings.seed_dev_data_on_empty and is_empty):
                seed_dev_data(session, storage=_dev_document_storage(settings))
    finally:
        engine.dispose()


def _cli() -> int:
    parser = argparse.ArgumentParser(description="LinkAuto development database seeder")
    group = parser.add_mutually_exclusive_group()
    group.add_argument(
        "--seed",
        action="store_true",
        help="Ensure schema exists and seed idempotently (works for SQLite and PostgreSQL).",
    )
    group.add_argument(
        "--reset",
        action="store_true",
        help="Recreate tables and re-seed demo data (development/test/ci only).",
    )
    args = parser.parse_args()
    settings = get_settings()

    if args.reset and not settings.is_development_like:
        return 1

    sqlite_file = _sqlite_file_from_url(settings.database_url)
    if args.reset and sqlite_file is not None and sqlite_file.exists():
        sqlite_file.unlink()

    engine = create_db_engine(settings.database_url)
    try:
        if args.reset and sqlite_file is None:
            Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)
        with Session(engine) as session:
            seed_dev_data(session, storage=_dev_document_storage(settings))
    finally:
        engine.dispose()
    return 0


if __name__ == "__main__":
    raise SystemExit(_cli())
