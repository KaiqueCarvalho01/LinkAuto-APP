import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BookingReviewPanel } from "./BookingReviewPanel";
import { reviewService } from "../services/reviewService";
import { renderWithProviders } from "../test/renderWithProviders";

describe("BookingReviewPanel (RF06)", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("explains RN05 when booking is not REALIZADA yet", () => {
		const getSpy = vi.spyOn(reviewService, "getBookingReviews");

		renderWithProviders(
			<BookingReviewPanel
				bookingId="b-1"
				bookingStatus="CONFIRMADA"
				currentUserId="stu-1"
				counterpartName="Camila Rocha"
				isStudent={true}
				token="tok"
			/>,
		);

		expect(
			screen.getByText(/a avaliação mútua será liberada após a conclusão da aula/i),
		).toBeInTheDocument();
		expect(getSpy).not.toHaveBeenCalled();
	});

	it("lets user submit a rating + comment and shows counterpart review when present", async () => {
		const user = userEvent.setup();
		const onReviewSubmitted = vi.fn();
		vi.spyOn(reviewService, "getBookingReviews").mockResolvedValue([
			{
				id: "rev-inst",
				bookingId: "b-1",
				reviewerId: "inst-1",
				reviewedId: "stu-1",
				rating: 5,
				comment: "Aluno atento às orientações.",
				createdAt: "2026-12-01T16:00:00Z",
			},
		]);
		const submitSpy = vi.spyOn(reviewService, "submitReview").mockResolvedValue({
			id: "rev-stu",
			bookingId: "b-1",
			reviewerId: "stu-1",
			reviewedId: "inst-1",
			rating: 4,
			comment: "Muito paciente na baliza.",
			createdAt: "2026-12-01T17:00:00Z",
		});

		renderWithProviders(
			<BookingReviewPanel
				bookingId="b-1"
				bookingStatus="REALIZADA"
				currentUserId="stu-1"
				counterpartName="Camila Rocha"
				isStudent={true}
				token="tok"
				onReviewSubmitted={onReviewSubmitted}
			/>,
		);

		expect(await screen.findByText("Aluno atento às orientações.")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "4 estrelas" }));
		await user.type(screen.getByLabelText(/comentário/i), "Muito paciente na baliza.");
		await user.click(screen.getByRole("button", { name: /enviar avaliação/i }));

		await waitFor(() => {
			expect(submitSpy).toHaveBeenCalledWith("b-1", 4, "Muito paciente na baliza.", "tok");
		});
		expect(await screen.findByText("Sua avaliação enviada")).toBeInTheDocument();
		expect(screen.getByText("Muito paciente na baliza.")).toBeInTheDocument();
		expect(onReviewSubmitted).toHaveBeenCalledTimes(1);
	});
});
