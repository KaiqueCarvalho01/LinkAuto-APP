from typing import TYPE_CHECKING

import pytest

from app.models.booking import Booking
from app.models.booking_message import BookingMessage
from app.services.booking_message_service import (
    BookingMessageAccessError,
    BookingMessageClosedError,
    BookingMessageService,
)
from app.services.notification_service import InMemoryEmailGateway, NotificationService
from tests.factories import seed_participants

if TYPE_CHECKING:
    from sqlmodel import Session


@pytest.fixture
def mock_notification_service() -> tuple[NotificationService, InMemoryEmailGateway]:
    gateway = InMemoryEmailGateway()
    return NotificationService(email_gateway=gateway), gateway


def test_send_message_creates_record_and_dispatches_email(
    db_session: Session,
    mock_notification_service: tuple[NotificationService, InMemoryEmailGateway],
) -> None:
    """send_message persists the message and notifies the opposing party (new_booking_message)."""
    notification_svc, gateway = mock_notification_service

    # Setup booking
    seed_participants(db_session, "student-456", "instructor-789")
    booking = Booking(
        id="booking-123",
        student_id="student-456",
        instructor_id="instructor-789",
        status="CONFIRMADA",
    )
    db_session.add(booking)
    db_session.flush()

    service = BookingMessageService(db_session, notification_service=notification_svc)

    # Sender is the student. Recipient is the instructor.
    msg = service.send_message(
        booking_id="booking-123",
        sender_id="student-456",
        content="Olá, professor!",
    )

    assert msg.id is not None
    assert msg.booking_id == "booking-123"
    assert msg.sender_id == "student-456"
    assert msg.content == "Olá, professor!"

    # Verify email notification was dispatched
    assert len(gateway.sent_messages) == 1
    email = gateway.sent_messages[0]
    assert email["recipients"] == ["instructor-789@seed.test"]
    assert "Olá, professor!" in email["body"]
    # Addressed by name (fallbacks here: the profiles have none), never by internal ID
    assert "Aluno enviou uma mensagem" in email["body"]
    assert "student-456" not in email["body"]


def test_send_message_rejects_unauthorized_sender(db_session: Session) -> None:
    """send_message raises access error if sender is not part of the booking."""
    seed_participants(db_session, "student-456", "instructor-789")
    booking = Booking(
        id="booking-123",
        student_id="student-456",
        instructor_id="instructor-789",
        status="CONFIRMADA",
    )
    db_session.add(booking)
    db_session.flush()

    service = BookingMessageService(db_session)

    with pytest.raises(BookingMessageAccessError):
        service.send_message(
            booking_id="booking-123",
            sender_id="intruder-999",
            content="Hackeando",
        )


def test_list_messages_retrieves_chronologically(db_session: Session) -> None:
    """list_messages returns all messages in chronological order and checks authorization."""
    seed_participants(db_session, "student-456", "instructor-789")
    booking = Booking(
        id="booking-123",
        student_id="student-456",
        instructor_id="instructor-789",
        status="CONFIRMADA",
    )
    db_session.add(booking)
    db_session.flush()

    service = BookingMessageService(db_session)

    # Send multiple messages
    msg1 = BookingMessage(
        booking_id="booking-123",
        sender_id="student-456",
        content="Mensagem 1",
    )
    msg2 = BookingMessage(
        booking_id="booking-123",
        sender_id="instructor-789",
        content="Mensagem 2",
    )
    db_session.add_all([msg1, msg2])
    db_session.flush()

    # Authorized user lists
    messages = service.list_messages(booking_id="booking-123", user_id="student-456")
    assert len(messages) == 2
    assert messages[0].content == "Mensagem 1"
    assert messages[1].content == "Mensagem 2"

    # Unauthorized user gets blocked
    with pytest.raises(BookingMessageAccessError):
        service.list_messages(booking_id="booking-123", user_id="intruder-999")


@pytest.mark.parametrize("status", ["PENDENTE", "REALIZADA", "CANCELADA"])
def test_send_message_rejects_non_confirmed_booking(db_session: Session, status: str) -> None:
    """RF09: sending new messages is restricted exclusively to CONFIRMADA bookings."""
    seed_participants(db_session, "student-456", "instructor-789")
    booking = Booking(
        id="booking-non-conf",
        student_id="student-456",
        instructor_id="instructor-789",
        status=status,
    )
    db_session.add(booking)
    db_session.flush()

    service = BookingMessageService(db_session)
    with pytest.raises(BookingMessageClosedError):
        service.send_message(
            booking_id="booking-non-conf",
            sender_id="student-456",
            content="Tentando enviar fora de CONFIRMADA",
        )
