import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BookingMessagePanel } from "./BookingMessagePanel";
import { messageService } from "../services/messageService";
import { renderWithProviders } from "../test/renderWithProviders";

describe("BookingMessagePanel (RF09)", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("blocks messaging with clear guidance when booking is PENDENTE", () => {
		const getSpy = vi.spyOn(messageService, "getBookingMessages");

		renderWithProviders(
			<BookingMessagePanel
				bookingId="b-1"
				bookingStatus="PENDENTE"
				currentUserId="stu-1"
				counterpartName="Camila Rocha"
				token="tok"
			/>,
		);

		expect(
			screen.getByText(/mensagens disponíveis após a confirmação da aula/i),
		).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /enviar mensagem/i })).not.toBeInTheDocument();
		expect(getSpy).not.toHaveBeenCalled();
	});

	it("lists messages and sends new messages when booking is CONFIRMADA", async () => {
		const user = userEvent.setup();
		vi.spyOn(messageService, "getBookingMessages").mockResolvedValue([
			{
				id: "m-1",
				bookingId: "b-1",
				senderId: "inst-1",
				content: "Nos vemos em frente ao parque.",
				createdAt: "2026-12-01T14:00:00Z",
			},
		]);
		const sendSpy = vi.spyOn(messageService, "sendMessage").mockResolvedValue({
			id: "m-2",
			bookingId: "b-1",
			senderId: "stu-1",
			content: "Combinado, chego 10 min antes!",
			createdAt: "2026-12-01T14:05:00Z",
		});

		renderWithProviders(
			<BookingMessagePanel
				bookingId="b-1"
				bookingStatus="CONFIRMADA"
				currentUserId="stu-1"
				counterpartName="Camila Rocha"
				token="tok"
			/>,
		);

		expect(await screen.findByText("Nos vemos em frente ao parque.")).toBeInTheDocument();

		const input = screen.getByLabelText(/nova mensagem/i);
		await user.type(input, "Combinado, chego 10 min antes!");
		await user.click(screen.getByRole("button", { name: /enviar mensagem/i }));

		await waitFor(() => {
			expect(sendSpy).toHaveBeenCalledWith("b-1", "Combinado, chego 10 min antes!", "tok");
		});
		expect(await screen.findByText("Combinado, chego 10 min antes!")).toBeInTheDocument();
	});

	it("shows read-only history without composer when booking is REALIZADA", async () => {
		vi.spyOn(messageService, "getBookingMessages").mockResolvedValue([
			{
				id: "m-1",
				bookingId: "b-1",
				senderId: "stu-1",
				content: "Aula excelente!",
				createdAt: "2026-12-01T14:00:00Z",
			},
		]);

		renderWithProviders(
			<BookingMessagePanel
				bookingId="b-1"
				bookingStatus="REALIZADA"
				currentUserId="stu-1"
				counterpartName="Camila Rocha"
				token="tok"
			/>,
		);

		expect(await screen.findByText("Aula excelente!")).toBeInTheDocument();
		expect(screen.getByText(/conversa encerrada \(somente leitura\)/i)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /enviar mensagem/i })).not.toBeInTheDocument();
	});
});
