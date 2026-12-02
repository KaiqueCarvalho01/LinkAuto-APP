import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import AdminDashboard from "./AdminDashboard";
import { adminService } from "../services/adminService";
import { renderWithProviders } from "../test/renderWithProviders";
import type { ApiBookingResource } from "../types/api.types";
import type { DashboardRequest, UserAccount } from "../types/session";

const PENDING_REQ: DashboardRequest = {
	id: "inst-pending-1",
	name: "Helena Duarte",
	city: "Mogi Mirim - SP",
	date: "Pendente",
	time: "Revisão",
	specialties: ["Baliza", "Medo de Dirigir"],
};

const INSTRUCTOR_ACCOUNT: UserAccount = {
	id: "inst-app-1",
	email: "marcos@linkauto.com.br",
	roles: ["INSTRUTOR"],
	is_active: true,
	student_profile: null,
	instructor_profile: {
		slug: "marcos-lima-mogi-mirim-abcd",
		full_name: "Marcos Lima",
		city: "Mogi Mirim",
		state: "SP",
		detran_status: "APROVADO",
	},
	created_at: "2026-11-01T10:00:00Z",
	updated_at: "2026-11-01T10:00:00Z",
};

const ADMIN_BOOKING: ApiBookingResource = {
	id: "book-admin-1",
	student_id: "stu-1",
	instructor_id: "inst-app-1",
	status: "CONFIRMADA",
	location_description: "Parque Lavapés",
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
			booking_id: "book-admin-1",
			slot_id: "s-1",
			slot: {
				id: "s-1",
				starts_at: "2026-12-05T14:00:00Z",
				ends_at: "2026-12-05T16:00:00Z",
				status: "RESERVADO",
			},
		},
	],
	student: {
		slug: "lucas-silva-1234",
		full_name: "Lucas Silva",
		avatar_url: null,
	},
	instructor: {
		slug: "marcos-lima-mogi-mirim-abcd",
		full_name: "Marcos Lima",
		avatar_url: null,
		city: "Mogi Mirim",
		state: "SP",
	},
};

describe("AdminDashboard", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("renders KPIs, LGPD notice, error alert and DETRAN document inspection links", async () => {
		const user = userEvent.setup();
		vi.spyOn(adminService, "getInstructors").mockResolvedValue({
			items: [],
			total: 0,
			page: 1,
			pageSize: 50,
		});
		vi.spyOn(adminService, "getAdminBookings").mockResolvedValue({
			items: [],
			total: 0,
			page: 1,
			pageSize: 20,
		});
		const docsSpy = vi
			.spyOn(adminService, "getInstructorDocuments")
			.mockResolvedValue([
				{
					id: "doc-1",
					uploaded_at: "2026-12-01T12:00:00Z",
					review_status: "PENDENTE",
					expires_in: 300,
					detran_credential: {
						url: "http://localhost:8000/api/v1/local-documents/token-detran",
						content_type: "application/pdf",
					},
					criminal_record: {
						url: "http://localhost:8000/api/v1/local-documents/token-criminal",
						content_type: "application/pdf",
					},
				},
			]);

		renderWithProviders(
			<AdminDashboard
				adminName="Admin LinkAuto"
				token="tok-admin"
				requests={[PENDING_REQ]}
				pendingTotal={5}
				adminStats={{
					totalInstructors: 9,
					pendingInstructors: 2,
					approvedInstructors: 6,
					rejectedInstructors: 1,
					totalStudents: 4,
					totalBookings: 12,
				}}
				actionError="Falha temporária ao aprovar instrutor."
			/>,
		);

		expect(screen.getByText("Painel Administrativo")).toBeInTheDocument();
		expect(screen.getAllByText("Instrutores Pendentes").length).toBeGreaterThan(0);
		expect(screen.getByText("5 na fila")).toBeInTheDocument();
		expect(screen.getByText("6")).toBeInTheDocument();
		expect(screen.getByText("4")).toBeInTheDocument();
		expect(screen.getByText("12")).toBeInTheDocument();
		expect(screen.getByRole("alert")).toHaveTextContent(
			"Falha temporária ao aprovar instrutor.",
		);
		expect(screen.getByText(/excluídos permanentemente/i)).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: /inspecionar documentos/i }));

		await waitFor(() => {
			expect(docsSpy).toHaveBeenCalledWith("inst-pending-1", "tok-admin");
		});
		expect(
			await screen.findByRole("link", { name: /abrir credencial detran/i }),
		).toHaveAttribute(
			"href",
			"http://localhost:8000/api/v1/local-documents/token-detran",
		);
		expect(
			screen.getByRole("link", { name: /abrir antecedentes criminais/i }),
		).toHaveAttribute(
			"href",
			"http://localhost:8000/api/v1/local-documents/token-criminal",
		);
	});

	it("validates reject reason length and handles approve/reject callbacks", async () => {
		const user = userEvent.setup();
		const onApprove = vi.fn().mockResolvedValue(undefined);
		const onReject = vi.fn().mockResolvedValue(undefined);
		vi.spyOn(adminService, "getInstructors").mockResolvedValue({
			items: [],
			total: 0,
			page: 1,
			pageSize: 50,
		});
		vi.spyOn(adminService, "getAdminBookings").mockResolvedValue({
			items: [],
			total: 0,
			page: 1,
			pageSize: 20,
		});

		renderWithProviders(
			<AdminDashboard
				token="tok-admin"
				requests={[PENDING_REQ]}
				onApprove={onApprove}
				onReject={onReject}
			/>,
		);

		await user.click(screen.getByRole("button", { name: /aprovar/i }));
		expect(onApprove).toHaveBeenCalledWith("inst-pending-1");

		await user.click(screen.getByRole("button", { name: /recusar/i }));
		const confirmBtn = screen.getByRole("button", { name: /confirmar recusa/i });
		expect(confirmBtn).toBeDisabled();

		await user.type(
			screen.getByLabelText(/motivo da recusa/i),
			"  Credencial ilegível ",
		);
		expect(confirmBtn).toBeEnabled();
		await user.click(confirmBtn);

		await waitFor(() => {
			expect(onReject).toHaveBeenCalledWith("inst-pending-1", "Credencial ilegível");
		});
	});

	it("loads instructor directory with filters and generates password reset links", async () => {
		const user = userEvent.setup();
		const listSpy = vi
			.spyOn(adminService, "getInstructors")
			.mockResolvedValue({
				items: [INSTRUCTOR_ACCOUNT],
				total: 1,
				page: 1,
				pageSize: 50,
			});
		vi.spyOn(adminService, "getAdminBookings").mockResolvedValue({
			items: [],
			total: 0,
			page: 1,
			pageSize: 20,
		});
		const resetSpy = vi
			.spyOn(adminService, "issuePasswordResetLink")
			.mockResolvedValue({
				reset_url: "http://localhost:5173/password-reset/confirm?token=abc",
				expires_at: "2026-12-02T20:00:00Z",
			});

		renderWithProviders(<AdminDashboard token="tok-admin" />);

		await user.click(screen.getByRole("tab", { name: /diretório de instrutores/i }));

		expect(await screen.findByText("Marcos Lima")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /perfil público/i })).toHaveAttribute(
			"href",
			"/instructors/marcos-lima-mogi-mirim-abcd",
		);

		await user.click(screen.getByRole("button", { name: "Aprovados" }));
		await waitFor(() => {
			expect(listSpy).toHaveBeenCalledWith("tok-admin", "APROVADO");
		});

		await user.click(
			screen.getByRole("button", { name: /gerar link de redefinição/i }),
		);
		await waitFor(() => {
			expect(resetSpy).toHaveBeenCalledWith("inst-app-1", "tok-admin");
		});
		expect(
			await screen.findByText(
				"http://localhost:5173/password-reset/confirm?token=abc",
			),
		).toBeInTheDocument();
	});

	it("runs booking maintenance jobs and performs audited booking status override", async () => {
		const user = userEvent.setup();
		vi.spyOn(adminService, "getInstructors").mockResolvedValue({
			items: [],
			total: 0,
			page: 1,
			pageSize: 50,
		});
		vi.spyOn(adminService, "getAdminBookings").mockResolvedValue({
			items: [ADMIN_BOOKING],
			total: 1,
			page: 1,
			pageSize: 20,
		});
		const jobSpy = vi.spyOn(adminService, "runBookingJob").mockResolvedValue({
			processed: 3,
			booking_ids: ["b1", "b2", "b3"],
			failed: 0,
			failed_booking_ids: [],
		});
		const overrideSpy = vi
			.spyOn(adminService, "overrideBookingStatus")
			.mockResolvedValue({ ...ADMIN_BOOKING, status: "CANCELADA" });
		const onStatsRefresh = vi.fn().mockResolvedValue(undefined);

		renderWithProviders(
			<AdminDashboard token="tok-admin" onStatsRefresh={onStatsRefresh} />,
		);

		await user.click(screen.getByRole("tab", { name: /operações & reservas/i }));

		expect(await screen.findByText(/Lucas Silva → Marcos Lima/)).toBeInTheDocument();

		await user.click(
			screen.getByRole("button", { name: /executar conclusão automática/i }),
		);
		await waitFor(() => {
			expect(jobSpy).toHaveBeenCalledWith("booking-completion", "tok-admin");
		});
		expect(await screen.findByText(/3 reservas processadas/i)).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: /sobrescrever status/i }));
		const applyBtn = screen.getByRole("button", { name: /aplicar sobrescrita/i });
		expect(applyBtn).toBeDisabled();

		await user.selectOptions(
			screen.getByLabelText(/novo status da reserva/i),
			"CANCELADA",
		);
		await user.type(
			screen.getByLabelText(/justificativa da sobrescrita/i),
			"Acordo administrativo registrado",
		);
		expect(applyBtn).toBeEnabled();
		await user.click(applyBtn);

		await waitFor(() => {
			expect(overrideSpy).toHaveBeenCalledWith(
				"book-admin-1",
				"CANCELADA",
				"Acordo administrativo registrado",
				"tok-admin",
			);
			expect(onStatsRefresh).toHaveBeenCalled();
		});
	});
});
