from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

from sqlmodel import col, update

from app.domain.booking import BookingStatus
from app.models.slot import Slot
from app.models.user import InstructorProfile, UserRole
from tests.factories import admin_headers

if TYPE_CHECKING:
    from fastapi.testclient import TestClient
    from httpx2 import Response
    from sqlmodel import Session


def _register(client: TestClient, email: str, role: UserRole, full_name: str, phone: str) -> str:
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "password123",
            "roles": [role.value],
            "fullName": full_name,
            "phone": phone,
            "city": "São Paulo",
            "state": "SP",
        },
    )
    assert resp.status_code == 201
    assert resp.headers.get("X-Correlation-ID") is not None
    return resp.json()["data"]["id"]


def _login(client: TestClient, email: str) -> dict[str, str]:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": "password123"})
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['data']['access_token']}"}


def _create_consecutive_slots(client: TestClient, headers_instructor: dict[str, str]) -> list[str]:
    start = (datetime.now(UTC) + timedelta(hours=2)).replace(minute=0, second=0, microsecond=0)
    slot_ids = []
    for i in range(2):
        resp = client.post(
            "/api/v1/instructors/me/slots",
            json={
                "starts_at": (start + timedelta(hours=i)).isoformat(),
                "ends_at": (start + timedelta(hours=i + 1)).isoformat(),
            },
            headers=headers_instructor,
        )
        assert resp.status_code == 201
        slot_ids.append(resp.json()["data"]["id"])
    return slot_ids


def _complete_booking(
    client: TestClient,
    db_session: Session,
    booking_id: str,
    slot_ids: list[str],
    headers_admin: dict[str, str],
) -> None:
    """Backdate the slots (simulating time passing) and run the completion job."""
    db_session.exec(
        update(Slot)
        .where(col(Slot.id).in_(slot_ids))
        .values(
            starts_at=datetime.now(UTC) - timedelta(hours=5),
            ends_at=datetime.now(UTC) - timedelta(hours=3),
        )
    )
    db_session.commit()

    resp_job = client.post("/api/v1/jobs/booking-completion", headers=headers_admin)
    assert resp_job.status_code == 200
    assert resp_job.json()["data"]["processed"] == 1
    assert resp_job.json()["data"]["booking_ids"] == [booking_id]


def _post(
    client: TestClient, url: str, payload: dict[str, object], headers: dict[str, str]
) -> Response:
    resp = client.post(url, json=payload, headers=headers)
    assert resp.status_code == 201
    return resp


def test_happy_path_e2e_journey(client: TestClient, db_session: Session) -> None:
    """End-to-end happy-path integration smoke test for student-instructor-admin lifecycle."""
    # 1. Register users and authenticate all roles
    _register(client, "student_e2e@test.com", UserRole.ALUNO, "Student E2E", "11999999999")
    instructor_id = _register(
        client, "inst_e2e@test.com", UserRole.INSTRUTOR, "Instructor E2E", "11988888888"
    )
    headers_admin = admin_headers(db_session)
    headers_student = _login(client, "student_e2e@test.com")
    headers_instructor = _login(client, "inst_e2e@test.com")

    # 2. Admin approves the instructor to make them visible
    resp = client.patch(f"/api/v1/admin/instructors/{instructor_id}/approve", headers=headers_admin)
    assert resp.status_code == 200

    # 3. Instructor creates 2 consecutive slots
    slot_ids = _create_consecutive_slots(client, headers_instructor)

    # 4. Student searches for instructors and verifies visibility
    resp = client.get(
        "/api/v1/users/public-instructors?city=S%C3%A3o%20Paulo", headers=headers_student
    )
    assert resp.status_code == 200
    profile = db_session.get(InstructorProfile, instructor_id)
    assert profile is not None
    assert [inst["slug"] for inst in resp.json()["data"]] == [profile.slug]
    assert instructor_id not in resp.text

    # 5. Student books both slots; instructor confirms; both exchange RF09 messages
    resp = _post(
        client,
        "/api/v1/bookings",
        {"instructor_id": instructor_id, "slot_ids": slot_ids},
        headers_student,
    )
    booking_id = resp.json()["data"]["id"]
    assert resp.json()["data"]["status"] == BookingStatus.PENDENTE.value

    resp = client.patch(f"/api/v1/bookings/{booking_id}/confirm", headers=headers_instructor)
    assert resp.status_code == 200
    assert resp.json()["data"]["status"] == BookingStatus.CONFIRMADA.value

    messages_url = f"/api/v1/bookings/{booking_id}/messages"
    _post(
        client,
        messages_url,
        {"content": "Olá, instrutor! Nos vemos no ponto combinado."},
        headers_student,
    )
    _post(
        client,
        messages_url,
        {"content": "Combinado! Já deixei o carro preparado."},
        headers_instructor,
    )

    # 6. The lesson takes place and the completion job marks it REALIZADA; history stays readable
    _complete_booking(client, db_session, booking_id, slot_ids, headers_admin)
    resp = client.get(messages_url, headers=headers_student)
    assert resp.status_code == 200
    assert len(resp.json()["data"]) == 2

    closed_resp = client.post(
        messages_url, json={"content": "Conversa já encerrada"}, headers=headers_student
    )
    assert closed_resp.status_code == 409

    # 7. After completion, student and instructor submit mutual reviews (RF06)
    reviews_url = f"/api/v1/bookings/{booking_id}/reviews"
    _post(
        client, reviews_url, {"rating": 5, "comment": "Instrutor muito atencioso."}, headers_student
    )
    _post(client, reviews_url, {"rating": 4, "comment": "Aluno dedicado."}, headers_instructor)

    # 8. Only the student's review of the instructor is public
    instructor_profile = db_session.get(InstructorProfile, instructor_id)
    assert instructor_profile is not None
    resp = client.get(f"/api/v1/instructors/{instructor_profile.slug}/reviews")
    assert resp.status_code == 200
    reviews_list = resp.json()["data"]
    assert len(reviews_list) == 1
    assert reviews_list[0]["rating"] == 5
    assert reviews_list[0]["comment"] == "Instrutor muito atencioso."
