import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import InstructorDashboard from "./InstructorDashboard";
import { bookingService } from "../services/bookingService";
import { instructorService } from "../services/instructorService";
import { reviewService } from "../services/reviewService";
import { renderWithProviders } from "../test/renderWithProviders";
import type { ApiBookingResource } from "../types/api.types";
import type { DashboardRequest } from "../types/session";

const REQUEST: DashboardRequest = {
	id: "book-req-1",
	name: "Lucas Ferreira",
	city: "Mogi Mirim - SP",
	neighborhood: "Centro",
	date: "Terça-feira, 09/12/2026",
	time: "14:00 - 16:00",
	specialties: ["Baliza", "Primeira Habilitação"],
};

const CONFIRMED_API_BOOKING: ApiBookingResource = {
	id: "book-conf-1",
	student_id: "stu-1",
	instructor_id: "inst-1",
	status: "CONFIRMADA",
	location_description: "Praça Rui Barbosa",
	latitude: -22.43,
	longitude: -46.96,
	created_at: "2026-12-01T10:00:00Z",
	confirmed_at: "2026-12-01T11:00:00Z",
	cancelled_at: null,
	cancelled_by: null,
	cancellation_reason: null,
	slots: [
		{
			id: "bs-1",
			booking_id: "book-conf-1",
			slot_id: "s-1",
			slot: {
				id: "s-1",
				starts_at: "2026-12-04T14:00:00Z",
				ends_at: "2026-12-04T16:00:00Z",
				status: "RESERVADO",
			},
		},
	],
	student: {
		slug: "lucas-ferreira-mogi-mirim-1111",
		full_name: "Lucas Ferreira",
		avatar_url: null,
	},
	instructor: null,
};

describe("InstructorDashboard", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("renders KPIs, real rating, public profile slug link and default requests tab", () => {
		renderWithProviders(
			<InstructorDashboard
				instructorData={{ name: "Marcos Lima", rating: { average: 4.75, count: 4 } }}
				instructorSlug="marcos-lima-mogi-mirim-abcd"
				detranStatus="APROVADO"
				requests={[]}
				instructorStats={{
					totalLessons: 18,
					totalHours: 36,
					uniqueStudents: 9,
					pendingBookings: 0,
				}}
			/>,
		);

		expect(screen.getByText("Painel do Instrutor")).toBeInTheDocument();
		expect(screen.getByText("Marcos Lima")).toBeInTheDocument();
		expect(screen.getByText("4.8 (4 avaliações)")).toBeInTheDocument();
		expect(screen.getByText("18")).toBeInTheDocument();
		expect(screen.getByText("36h")).toBeInTheDocument();
		expect(screen.getByText("9")).toBeInTheDocument();
		expect(screen.getByText("Nenhuma solicitação pendente no momento.")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /ver perfil público/i })).toHaveAttribute(
			"href",
			"/instructors/marcos-lima-mogi-mirim-abcd",
		);
	});

	it("shows zero reviews label instead of fake 5.0 rating", () => {
		renderWithProviders(
			<InstructorDashboard instructorData={{ name: "Novo Instrutor", rating: { average: 0, count: 0 } }} />,
		);

		expect(screen.getByText("Sem avaliações ainda")).toBeInTheDocument();
		expect(screen.queryByText("5.0")).not.toBeInTheDocument();
	});

	it("accepts and rejects pending booking requests and links to details", async () => {
		const user = userEvent.setup();
		const onAccept = vi.fn().mockResolvedValue(undefined);
		const onReject = vi.fn().mockResolvedValue(undefined);

		renderWithProviders(
			<InstructorDashboard
				requests={[REQUEST]}
				onAccept={onAccept}
				onReject={onReject}
			/>,
		);

		expect(screen.getByRole("link", { name: /detalhes/i })).toHaveAttribute(
			"href",
			"/bookings/book-req-1",
		);

		await user.click(screen.getByRole("button", { name: /aceitar/i }));
		expect(onAccept).toHaveBeenCalledWith("book-req-1");

		await user.click(screen.getByRole("button", { name: /recusar/i }));
		expect(onReject).toHaveBeenCalledWith("book-req-1");
	});

	it("loads Minhas Aulas tab, lets instructor complete a confirmed lesson and links to chat", async () => {
		const user = userEvent.setup();
		const getLessonsSpy = vi
			.spyOn(bookingService, "getInstructorBookings")
			.mockResolvedValue([
				{
					id: "book-conf-1",
					status: "CONFIRMADA",
					studentName: "Lucas Ferreira",
					studentSlug: "lucas-ferreira-mogi-mirim-1111",
					locationDescription: "Praça Rui Barbosa",
					dateLabel: "Sexta-feira, 04/12/2026",
					timeLabel: "14:00 - 16:00",
					startsAt: "2026-12-04T14:00:00Z",
					endsAt: "2026-12-04T16:00:00Z",
				},
			]);
		const completeSpy = vi
			.spyOn(bookingService, "completeBooking")
			.mockResolvedValue({ ...CONFIRMED_API_BOOKING, status: "REALIZADA" });
		const onBookingUpdated = vi.fn().mockResolvedValue(undefined);

		renderWithProviders(
			<InstructorDashboard
				token="tok"
				instructorSlug="marcos-lima"
				onBookingUpdated={onBookingUpdated}
			/>,
		);

		await user.click(screen.getByRole("tab", { name: /minhas aulas/i }));

		expect(await screen.findByText("Praça Rui Barbosa")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /abrir chat/i })).toHaveAttribute(
			"href",
			"/bookings/book-conf-1",
		);

		await user.click(screen.getByRole("button", { name: /marcar como realizada/i }));
		await user.click(screen.getByRole("button", { name: /confirmar conclusão/i }));

		await waitFor(() => {
			expect(completeSpy).toHaveBeenCalledWith("book-conf-1", "tok");
			expect(onBookingUpdated).toHaveBeenCalled();
		});
		expect(getLessonsSpy).toHaveBeenCalled();
	});

	it("loads received reviews tab using instructor public slug", async () => {
		const user = userEvent.setup();
		vi.spyOn(reviewService, "getInstructorReviews").mockResolvedValue([
			{
				id: "rev-1",
				reviewer: {
					id: "stu-1",
					slug: "lucas-ferreira-1111",
					full_name: "Lucas Ferreira",
					avatar_url: null,
				},
				rating: 5,
				comment: "Excelente didática para baliza!",
				created_at: "2026-12-01T18:00:00Z",
			},
		]);

		renderWithProviders(
			<InstructorDashboard instructorSlug="marcos-lima-mogi-mirim-abcd" />,
		);

		await user.click(screen.getByRole("tab", { name: /avaliações recebidas/i }));

		expect(
			await screen.findByText("Excelente didática para baliza!"),
		).toBeInTheDocument();
		expect(screen.getByText("★ 5/5")).toBeInTheDocument();
	});

	it("renders conditional DETRAN document upload card when pending and submits multipart files", async () => {
		const user = userEvent.setup();
		const uploadSpy = vi.spyOn(instructorService, "uploadDocuments").mockResolvedValue({
			instructor_id: "inst-pending-1",
			document_id: "doc-1",
			uploaded_at: "2026-12-02T12:00:00Z",
		});

		renderWithProviders(
			<InstructorDashboard
				instructorId="inst-pending-1"
				detranStatus="PENDENTE"
				token="tok"
			/>,
		);

		expect(screen.getByText("Credenciamento DETRAN obrigatório")).toBeInTheDocument();

		const detranFile = new File(["%PDF-1.4"], "detran.pdf", { type: "application/pdf" });
		const criminalFile = new File(["%PDF-1.4"], "antecedentes.pdf", {
			type: "application/pdf",
		});

		await user.upload(screen.getByLabelText(/credencial detran/i), detranFile);
		await user.upload(
			screen.getByLabelText(/certidão de antecedentes criminais/i),
			criminalFile,
		);
		await user.click(
			screen.getByRole("button", { name: /enviar documentos para validação/i }),
		);

		await waitFor(() => {
			expect(uploadSpy).toHaveBeenCalledWith(
				"inst-pending-1",
				detranFile,
				criminalFile,
				"tok",
			);
		});
		expect(
			await screen.findByText(/documentos enviados com sucesso/i),
		).toBeInTheDocument();
	});
});
