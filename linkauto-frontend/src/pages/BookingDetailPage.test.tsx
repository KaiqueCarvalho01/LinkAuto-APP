import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import BookingDetailPage from "./BookingDetailPage";
import { bookingService } from "../services/bookingService";
import { messageService } from "../services/messageService";
import { reviewService } from "../services/reviewService";
import { renderWithProviders } from "../test/renderWithProviders";
import type { ApiBookingResource } from "../types/api.types";

const baseBooking = (status: ApiBookingResource["status"]): ApiBookingResource => ({
	id: "booking-1",
	student_id: "stu-1",
	instructor_id: "inst-1",
	status,
	location_description: "Parque Lavapés, Mogi Mirim",
	latitude: -22.43,
	longitude: -46.96,
	created_at: "2026-12-01T10:00:00Z",
	confirmed_at: status === "PENDENTE" ? null : "2026-12-01T11:00:00Z",
	cancelled_at: null,
	cancelled_by: null,
	cancellation_reason: null,
	slots: [
		{
			id: "bs-1",
			booking_id: "booking-1",
			slot_id: "s-1",
			slot: {
				id: "s-1",
				starts_at: "2026-12-05T14:00:00Z",
				ends_at: "2026-12-05T15:00:00Z",
				status: "RESERVADO",
			},
		},
		{
			id: "bs-2",
			booking_id: "booking-1",
			slot_id: "s-2",
			slot: {
				id: "s-2",
				starts_at: "2026-12-05T15:00:00Z",
				ends_at: "2026-12-05T16:00:00Z",
				status: "RESERVADO",
			},
		},
	],
	instructor: {
		slug: "camila-rocha-mogi-mirim-8f2a",
		full_name: "Camila Rocha",
		avatar_url: null,
		city: "Mogi Mirim",
		state: "SP",
	},
	student: {
		slug: "gabriel-silva-mogi-mirim-1a2b",
		full_name: "Gabriel Silva",
		avatar_url: null,
	},
});

describe("BookingDetailPage", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("renders student view with booking location, instructor slug link and active chat", async () => {
		vi.spyOn(bookingService, "getBookingDetail").mockResolvedValue(baseBooking("CONFIRMADA"));
		vi.spyOn(messageService, "getBookingMessages").mockResolvedValue([]);

		renderWithProviders(
			<BookingDetailPage
				bookingId="booking-1"
				currentUserId="stu-1"
				token="tok"
				onBack={vi.fn()}
			/>,
		);

		expect(await screen.findByText("Camila Rocha")).toBeInTheDocument();
		expect(screen.getByText("Parque Lavapés, Mogi Mirim")).toBeInTheDocument();
		expect(screen.getByText("14:00 - 16:00 (2h)")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /Camila Rocha/i })).toHaveAttribute(
			"href",
			"/instructors/camila-rocha-mogi-mirim-8f2a",
		);
		expect(screen.getByLabelText(/nova mensagem/i)).toBeInTheDocument();
	});

	it("lets the instructor complete a CONFIRMADA lesson and unlocks mutual review", async () => {
		const user = userEvent.setup();
		vi.spyOn(bookingService, "getBookingDetail")
			.mockResolvedValueOnce(baseBooking("CONFIRMADA"))
			.mockResolvedValueOnce(baseBooking("REALIZADA"));
		const completeSpy = vi
			.spyOn(bookingService, "completeBooking")
			.mockResolvedValue(baseBooking("REALIZADA"));
		vi.spyOn(messageService, "getBookingMessages").mockResolvedValue([]);
		vi.spyOn(reviewService, "getBookingReviews").mockResolvedValue([]);

		renderWithProviders(
			<BookingDetailPage
				bookingId="booking-1"
				currentUserId="inst-1"
				token="tok"
				onBack={vi.fn()}
			/>,
		);

		expect(await screen.findByRole("link", { name: /Gabriel Silva/i })).toHaveAttribute(
			"href",
			"/students/gabriel-silva-mogi-mirim-1a2b",
		);

		await user.click(screen.getByRole("button", { name: /marcar como realizada/i }));
		await user.click(screen.getByRole("button", { name: /confirmar conclusão/i }));

		await waitFor(() => {
			expect(completeSpy).toHaveBeenCalledWith("booking-1", "tok");
		});
		expect(await screen.findByRole("button", { name: /enviar avaliação/i })).toBeInTheDocument();
	});
});
