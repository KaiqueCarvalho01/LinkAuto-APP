/* eslint-disable @typescript-eslint/no-explicit-any */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import MyLessons from "./MyLessons";
import { mockBookings } from "../test/fixtures/mockData";
import { renderWithProviders } from "../test/renderWithProviders";
import { bookingService } from "../services/bookingService";
import { apiError } from "../test/apiError";

describe("MyLessons - Cancelamento", () => {
	it("exibe confirmacao inline ao tentar cancelar aula e executa com sucesso", async () => {
		const onNewBooking = vi.fn();
		const user = userEvent.setup();

		// Mock da lista de bookings inicial e após cancelamento
		const initialBookings = [
			{ ...mockBookings[0], id: "booking-1", status: "PENDENTE" as const },
		] as any[];
		vi.spyOn(bookingService, "getMyBookings").mockResolvedValueOnce(initialBookings).mockResolvedValueOnce([]);
		const cancelSpy = vi.spyOn(bookingService, "cancelBooking").mockResolvedValue({} as any);

		renderWithProviders(
			<MyLessons token="mock-token" onNewBooking={onNewBooking} />
		);

		// Espera os bookings carregarem
		const cancelBtn = await screen.findByRole("button", { name: /cancelar aula/i });
		expect(cancelBtn).toBeInTheDocument();

		// Clica em Cancelar Aula
		await user.click(cancelBtn);

		// O botão original de cancelar some e aparecem as opções de confirmação inline
		expect(cancelBtn).not.toBeInTheDocument();

		const confirmBtn = screen.getByRole("button", { name: /sim, cancelar/i });
		const noBtn = screen.getByRole("button", { name: /não/i });
		expect(confirmBtn).toBeInTheDocument();
		expect(noBtn).toBeInTheDocument();

		// Clica em "Sim, cancelar"
		await user.click(confirmBtn);

		// Valida se o cancelBooking foi chamado com os argumentos corretos
		await waitFor(() => {
			expect(cancelSpy).toHaveBeenCalledWith("booking-1", "mock-token", "Cancelado pelo Aluno");
		});

		// Deve recarregar a lista (e como o segundo mockResolvedValueOnce retorna lista vazia, exibe mensagem de lista vazia)
		await screen.findByText(/nenhum agendamento encontrado/i);
	});

	it("mostra erro na tela se o cancelamento falhar e permite tentar novamente", async () => {
		const onNewBooking = vi.fn();
		const user = userEvent.setup();

		const initialBookings = [
			{ ...mockBookings[0], id: "booking-2", status: "PENDENTE" as const },
		] as any[];
		vi.spyOn(bookingService, "getMyBookings").mockResolvedValue(initialBookings);
		vi.spyOn(bookingService, "cancelBooking").mockRejectedValue(
			apiError(422, "INVALID_TRANSITION", "Cannot transition from CONCLUIDA to CANCELADA"),
		);

		renderWithProviders(
			<MyLessons token="mock-token" onNewBooking={onNewBooking} />
		);

		const cancelBtn = await screen.findByRole("button", { name: /cancelar aula/i });
		await user.click(cancelBtn);

		const confirmBtn = screen.getByRole("button", { name: /sim, cancelar/i });
		await user.click(confirmBtn);

		// Espera a mensagem de erro aparecer na tela
		await screen.findByText("Esta aula não pode mais ser cancelada. Atualize a página.");

		// O botão "Sim, cancelar" deve continuar na tela e não estar em loading após a falha
		expect(screen.getByRole("button", { name: /sim, cancelar/i })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /sim, cancelar/i })).not.toBeDisabled();
	});

	it("lista apenas as aulas do lado aluno (usuarios com dois papeis)", async () => {
		const getSpy = vi.spyOn(bookingService, "getMyBookings").mockResolvedValue([]);

		renderWithProviders(<MyLessons token="mock-token" onNewBooking={vi.fn()} />);

		await screen.findByText(/nenhum agendamento encontrado/i);
		expect(getSpy).toHaveBeenCalledWith("mock-token", { as: "student" });
	});

	it("permite ao aluno navegar para a busca diretamente pelo estado vazio de agendamentos", async () => {
		const onNewBooking = vi.fn();
		const user = userEvent.setup();
		vi.spyOn(bookingService, "getMyBookings").mockResolvedValue([]);

		renderWithProviders(<MyLessons token="mock-token" onNewBooking={onNewBooking} />);

		const searchBtn = await screen.findByRole("button", { name: /buscar instrutores/i });
		expect(searchBtn).toBeInTheDocument();
		await user.click(searchBtn);
		expect(onNewBooking).toHaveBeenCalledTimes(1);
	});

	it("filtra agendamentos por status e exibe link contextual para detalhes/chat da aula", async () => {
		const user = userEvent.setup();
		const items = [
			{ ...mockBookings[0], id: "b-pend", status: "PENDENTE" as const, locationDescription: "Centro Mogi" },
			{ ...mockBookings[1], id: "b-conf", status: "CONFIRMADA" as const, locationDescription: "Parque Lavapés" },
			{ ...mockBookings[2], id: "b-done", status: "REALIZADA" as const, locationDescription: "Estiva Gerbi" },
		] as any[];
		vi.spyOn(bookingService, "getMyBookings").mockResolvedValue(items);

		renderWithProviders(<MyLessons token="mock-token" onNewBooking={vi.fn()} />);

		expect(await screen.findByText("Parque Lavapés")).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /abrir chat e detalhes/i })).toHaveAttribute(
			"href",
			"/bookings/b-conf",
		);
		expect(screen.getByRole("link", { name: /avaliar e ver detalhes/i })).toHaveAttribute(
			"href",
			"/bookings/b-done",
		);
		expect(screen.getByRole("link", { name: /^ver detalhes$/i })).toHaveAttribute(
			"href",
			"/bookings/b-pend",
		);

		await user.click(screen.getByRole("button", { name: /confirmadas/i }));
		expect(screen.getByText("Parque Lavapés")).toBeInTheDocument();
		expect(screen.queryByText("Estiva Gerbi")).not.toBeInTheDocument();
	});
});
