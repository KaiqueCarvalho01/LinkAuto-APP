import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Lock, MessageSquare, RefreshCw, Send } from "lucide-react";
import {
	Badge,
	Box,
	Button,
	Heading,
	HStack,
	Skeleton,
	Stack,
	Text,
	Textarea,
} from "@chakra-ui/react";

import { apiErrorMessage } from "../services/apiErrorMessage";
import { messageService } from "../services/messageService";
import type { BookingMessage, BookingStatus } from "../types/booking";

interface BookingMessagePanelProps {
	readonly bookingId: string;
	readonly bookingStatus: BookingStatus;
	readonly currentUserId: string;
	readonly counterpartName: string;
	readonly token: string | undefined;
}

const MAX_MESSAGE_LENGTH = 2000;

const formatMessageTimestamp = (iso: string): string => {
	try {
		const date = new Date(iso);
		return date.toLocaleString("pt-BR", {
			day: "2-digit",
			month: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
		});
	} catch {
		return "";
	}
};

export function BookingMessagePanel({
	bookingId,
	bookingStatus,
	currentUserId,
	counterpartName,
	token,
}: BookingMessagePanelProps) {
	const [messages, setMessages] = useState<BookingMessage[]>([]);
	const [loadedKey, setLoadedKey] = useState<string | null>(null);
	const [refreshing, setRefreshing] = useState(false);
	const [sending, setSending] = useState(false);
	const [content, setContent] = useState("");
	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	const isPending = bookingStatus === "PENDENTE";
	const isConfirmed = bookingStatus === "CONFIRMADA";
	const isReadOnly = bookingStatus === "REALIZADA" || bookingStatus === "CANCELADA";
	const requestKey = token && !isPending ? `${bookingId}:${token}` : "";
	const loading = refreshing || (Boolean(requestKey) && loadedKey !== requestKey);

	useEffect(() => {
		if (!token || isPending) {
			return;
		}
		let active = true;
		const key = `${bookingId}:${token}`;
		messageService
			.getBookingMessages(bookingId, token)
			.then((data) => {
				if (active) {
					setMessages(data);
					setErrorMsg(null);
				}
			})
			.catch((err) => {
				console.error("Failed to load booking messages:", err);
				if (active) {
					setErrorMsg("Não foi possível carregar as mensagens desta reserva.");
				}
			})
			.finally(() => {
				if (active) setLoadedKey(key);
			});

		return () => {
			active = false;
		};
	}, [bookingId, isPending, token]);

	const handleRefresh = useCallback(async () => {
		if (!token || isPending) return;
		setRefreshing(true);
		setErrorMsg(null);
		try {
			const data = await messageService.getBookingMessages(bookingId, token);
			setMessages(data);
			setLoadedKey(`${bookingId}:${token}`);
		} catch (err) {
			console.error("Failed to refresh booking messages:", err);
			setErrorMsg("Não foi possível atualizar as mensagens.");
		} finally {
			setRefreshing(false);
		}
	}, [bookingId, isPending, token]);

	const handleSubmit = async (event: FormEvent) => {
		event.preventDefault();
		const trimmed = content.trim();
		if (!token || !trimmed || !isConfirmed) return;

		setSending(true);
		setErrorMsg(null);
		try {
			const sent = await messageService.sendMessage(bookingId, trimmed, token);
			setMessages((prev) => [...prev, sent]);
			setContent("");
		} catch (err) {
			console.error("Failed to send booking message:", err);
			setErrorMsg(
				apiErrorMessage(err, "Não foi possível enviar a mensagem. Tente novamente.", {
					CONFLICT: "Esta reserva não aceita mais novas mensagens.",
					RATE_LIMIT_EXCEEDED: "Você enviou muitas mensagens em seguida. Aguarde um minuto.",
				}),
			);
		} finally {
			setSending(false);
		}
	};

	return (
		<Box
			bg="surface.panel"
			border="1px solid"
			borderColor="border.default"
			borderRadius="2xl"
			p={{ base: 5, md: 6 }}>
			<Stack gap={4}>
				<HStack justify="space-between" align="start" flexWrap="wrap" gap={2}>
					<Stack gap={1}>
						<HStack gap={2}>
							<MessageSquare size={18} aria-hidden="true" />
							<Heading size="md" color="text.primary">
								Fórum da aula
							</Heading>
							{isConfirmed && (
								<Badge
									px={2.5}
									py={0.5}
									borderRadius="full"
									bg="state.success.bg"
									color="state.success.fg"
									fontSize="2xs"
									fontWeight="700">
									Canal ativo
								</Badge>
							)}
						</HStack>
						<Text fontSize="xs" color="text.muted">
							Comunicação assíncrona vinculada à reserva para combinar local e detalhes sem
							expor seu telefone pessoal.
						</Text>
					</Stack>

					{isConfirmed && (
						<Button
							size="xs"
							variant="outline"
							borderColor="border.default"
							color="text.secondary"
							loading={refreshing}
							onClick={() => void handleRefresh()}>
							<RefreshCw size={13} aria-hidden="true" />
							Atualizar
						</Button>
					)}
				</HStack>

				{errorMsg && (
					<HStack
						p={3.5}
						bg="state.danger.bg"
						color="state.danger.fg"
						borderRadius="xl"
						border="1px solid"
						borderColor="state.danger.border"
						gap={2}
						role="alert">
						<AlertTriangle size={16} aria-hidden="true" />
						<Text fontSize="xs" fontWeight="600">
							{errorMsg}
						</Text>
					</HStack>
				)}

				{isPending ? (
					<HStack
						p={4}
						bg="state.warning.bg"
						color="state.warning.fg"
						border="1px solid"
						borderColor="state.warning.border"
						borderRadius="xl"
						align="start"
						gap={3}>
						<Box flexShrink={0} mt="2px">
							<Lock size={16} aria-hidden="true" />
						</Box>
						<Stack gap={0.5}>
							<Text fontSize="sm" fontWeight="700">
								Mensagens disponíveis após a confirmação da aula pelo instrutor.
							</Text>
							<Text fontSize="xs" opacity={0.9}>
								Assim que a solicitação for confirmada, aluno e instrutor poderão trocar
								mensagens diretamente aqui.
							</Text>
						</Stack>
					</HStack>
				) : loading ? (
					<Stack gap={3}>
						<Skeleton h="54px" borderRadius="xl" w="75%" />
						<Skeleton h="54px" borderRadius="xl" w="70%" alignSelf="flex-end" />
					</Stack>
				) : (
					<Stack
						gap={3}
						maxH="380px"
						overflowY="auto"
						p={3}
						bg="surface.canvas"
						borderRadius="xl"
						border="1px solid"
						borderColor="border.subtle"
						role="log"
						aria-label="Histórico de mensagens da aula">
						{messages.length === 0 ? (
							<Box py={8} px={4} textAlign="center">
								<Text fontSize="sm" color="text.muted" fontWeight="500">
									{isConfirmed
										? "Nenhuma mensagem ainda. Inicie a conversa!"
										: "Nenhuma mensagem foi registrada nesta aula."}
								</Text>
							</Box>
						) : (
							messages.map((message) => {
								const isOwn = message.senderId === currentUserId;
								return (
									<Stack
										key={message.id}
										maxW={{ base: "88%", md: "78%" }}
										alignSelf={isOwn ? "flex-end" : "flex-start"}
										gap={1}>
										<Text
											fontSize="2xs"
											fontWeight="700"
											color="text.muted"
											textAlign={isOwn ? "right" : "left"}
											px={1}>
											{isOwn ? "Você" : counterpartName} ·{" "}
											{formatMessageTimestamp(message.createdAt)}
										</Text>
										<Box
											px={4}
											py={2.5}
											bg={isOwn ? "brand.solid" : "surface.muted"}
											color={isOwn ? "text.inverse" : "text.primary"}
											borderRadius="2xl"
											borderBottomRightRadius={isOwn ? "sm" : "2xl"}
											borderBottomLeftRadius={isOwn ? "2xl" : "sm"}>
											<Text fontSize="sm" whiteSpace="pre-wrap" lineHeight="1.5">
												{message.content}
											</Text>
										</Box>
									</Stack>
								);
							})
						)}
					</Stack>
				)}

				{isReadOnly && (
					<HStack
						px={3.5}
						py={2.5}
						bg="surface.muted"
						borderRadius="xl"
						border="1px solid"
						borderColor="border.subtle"
						color="text.secondary"
						gap={2}>
						<Lock size={14} aria-hidden="true" />
						<Text fontSize="xs" fontWeight="600">
							Conversa encerrada (somente leitura). O histórico permanece registrado para consulta.
						</Text>
					</HStack>
				)}

				{isConfirmed && (
					<Box as="form" onSubmit={(e) => void handleSubmit(e)}>
						<Stack gap={2.5}>
							<Text
								asChild
								fontSize="xs"
								fontWeight="700"
								color="text.secondary">
								<label htmlFor="booking-message-input">Nova mensagem</label>
							</Text>
							<Textarea
								id="booking-message-input"
								value={content}
								onChange={(e) => setContent(e.target.value)}
								maxLength={MAX_MESSAGE_LENGTH}
								rows={3}
								placeholder={`Escreva uma mensagem para ${counterpartName}...`}
								bg="surface.canvas"
								borderColor="border.default"
								color="text.primary"
								borderRadius="xl"
							/>
							<HStack justify="space-between" align="center" flexWrap="wrap" gap={2}>
								<Text fontSize="xs" color="text.muted" fontVariantNumeric="tabular-nums">
									{content.length}/{MAX_MESSAGE_LENGTH} caracteres
								</Text>
								<Button
									type="submit"
									size="sm"
									bg="brand.solid"
									color="text.inverse"
									_hover={{ bg: "brand.emphasized" }}
									loading={sending}
									disabled={!content.trim() || !token || sending}>
									<Send size={14} aria-hidden="true" />
									Enviar mensagem
								</Button>
							</HStack>
						</Stack>
					</Box>
				)}
			</Stack>
		</Box>
	);
}
