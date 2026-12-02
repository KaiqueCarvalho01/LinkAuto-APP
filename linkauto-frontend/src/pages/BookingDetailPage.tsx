import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
	AlertTriangle,
	ArrowLeft,
	Calendar,
	Check,
	CheckCheck,
	Clock,
	ExternalLink,
	MapPin,
	UserCircle2,
	X,
} from "lucide-react";
import {
	Box,
	Button,
	Container,
	Grid,
	Heading,
	HStack,
	Skeleton,
	Stack,
	Text,
} from "@chakra-ui/react";

import { BookingMessagePanel } from "../components/BookingMessagePanel";
import { BookingReviewPanel } from "../components/BookingReviewPanel";
import { BookingStatusBadge } from "../components/BookingStatusBadge";
import { BookingStatusTimeline } from "../components/BookingStatusTimeline";
import { apiErrorMessage } from "../services/apiErrorMessage";
import { bookingService, formatDateLabel, formatTimeLabel } from "../services/bookingService";
import type { ApiBookingResource } from "../types/api.types";
import type { BookingStatus } from "../types/booking";

interface BookingDetailPageProps {
	readonly bookingId: string;
	readonly currentUserId: string;
	readonly token: string | undefined;
	readonly onBack: (viewerRole: "student" | "instructor") => void;
}

export default function BookingDetailPage({
	bookingId,
	currentUserId,
	token,
	onBack,
}: BookingDetailPageProps) {
	const [booking, setBooking] = useState<ApiBookingResource | null>(null);
	const [loadedKey, setLoadedKey] = useState<string | null>(null);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	const [busyAction, setBusyAction] = useState<"confirm" | "complete" | "cancel" | null>(null);
	const [confirmingStep, setConfirmingStep] = useState<"complete" | "cancel" | null>(null);

	const requestKey = token ? `${bookingId}:${token}` : "";
	const loading = Boolean(requestKey) && loadedKey !== requestKey;

	const reload = useCallback(async () => {
		if (!token) return;
		const fresh = await bookingService.getBookingDetail(bookingId, token);
		setBooking(fresh);
		setLoadedKey(`${bookingId}:${token}`);
	}, [bookingId, token]);

	useEffect(() => {
		if (!token) return;
		let active = true;
		const key = `${bookingId}:${token}`;
		bookingService
			.getBookingDetail(bookingId, token)
			.then((data) => {
				if (active) {
					setBooking(data);
					setErrorMsg(null);
				}
			})
			.catch((err) => {
				console.error("Error loading booking details:", err);
				if (active) {
					setErrorMsg(
						apiErrorMessage(err, "Não foi possível carregar os detalhes desta aula.", {
							NOT_FOUND: "Agendamento não encontrado.",
							FORBIDDEN: "Você não participa deste agendamento.",
						}),
					);
				}
			})
			.finally(() => {
				if (active) setLoadedKey(key);
			});

		return () => {
			active = false;
		};
	}, [bookingId, token]);

	const viewerIsInstructor = booking ? booking.instructor_id === currentUserId : false;
	const viewerSide: "student" | "instructor" = viewerIsInstructor ? "instructor" : "student";

	const runLifecycleAction = async (
		kind: "confirm" | "complete" | "cancel",
		fn: () => Promise<ApiBookingResource>,
		fallbackMsg: string,
	) => {
		if (!token) return;
		setBusyAction(kind);
		setActionError(null);
		try {
			await fn();
			setConfirmingStep(null);
			await reload();
		} catch (err) {
			console.error(`Failed to ${kind} booking:`, err);
			setActionError(apiErrorMessage(err, fallbackMsg));
		} finally {
			setBusyAction(null);
		}
	};

	if (loading) {
		return (
			<Container maxW="6xl" py={8}>
				<Stack gap={6}>
					<Skeleton h="36px" w="180px" borderRadius="md" />
					<Skeleton h="200px" borderRadius="2xl" />
					<Grid templateColumns={{ base: "1fr", lg: "1.3fr 1fr" }} gap={6}>
						<Skeleton h="340px" borderRadius="2xl" />
						<Skeleton h="340px" borderRadius="2xl" />
					</Grid>
				</Stack>
			</Container>
		);
	}

	if (errorMsg || !booking) {
		return (
			<Container maxW="3xl" py={16}>
				<Stack
					gap={4}
					align="center"
					textAlign="center"
					bg="surface.panel"
					p={8}
					borderRadius="2xl"
					border="1px solid"
					borderColor="border.default">
					<Heading size="lg" color="text.primary">
						Aula indisponível
					</Heading>
					<Text color="text.secondary">
						{errorMsg || "Não foi possível exibir os detalhes deste agendamento."}
					</Text>
					<Button variant="outline" onClick={() => onBack("student")}>
						<ArrowLeft size={16} aria-hidden="true" />
						Voltar
					</Button>
				</Stack>
			</Container>
		);
	}

	const status = booking.status as BookingStatus;
	const sortedSlots = [...(booking.slots ?? [])].sort(
		(a, b) => new Date(a.slot.starts_at).getTime() - new Date(b.slot.starts_at).getTime(),
	);
	const dateSource = sortedSlots[0]?.slot.starts_at ?? booking.created_at;
	const dateLabel = formatDateLabel(dateSource);
	const timeLabel = formatTimeLabel(booking.slots);
	const durationHours = sortedSlots.length;

	const counterpartName = viewerIsInstructor
		? booking.student?.full_name || "Aluno LinkAuto"
		: booking.instructor?.full_name || "Instrutor LinkAuto";
	const counterpartPath = viewerIsInstructor
		? booking.student?.slug
			? `/students/${booking.student.slug}`
			: null
		: booking.instructor?.slug
			? `/instructors/${booking.instructor.slug}`
			: null;

	const isPending = status === "PENDENTE";
	const isConfirmed = status === "CONFIRMADA";
	const canCancel = isPending || isConfirmed;

	return (
		<Container maxW="6xl" py={8}>
			<Stack gap={6}>
				<HStack justify="space-between" align="center" flexWrap="wrap" gap={3}>
					<Button
						variant="ghost"
						size="sm"
						color="text.secondary"
						onClick={() => onBack(viewerSide)}>
						<ArrowLeft size={16} aria-hidden="true" />
						{viewerIsInstructor ? "Voltar ao painel" : "Voltar para meus agendamentos"}
					</Button>
				</HStack>

				<Box
					bg="surface.panel"
					border="1px solid"
					borderColor="border.default"
					borderRadius="2xl"
					p={{ base: 5, md: 6 }}>
					<Stack gap={5}>
						<HStack justify="space-between" align="start" flexWrap="wrap" gap={4}>
							<Stack gap={1.5}>
								<Text
									fontSize="xs"
									fontWeight="800"
									textTransform="uppercase"
									letterSpacing="0.08em"
									color="text.muted">
									{viewerIsInstructor ? "Reserva como instrutor" : "Detalhes da aula"}
								</Text>
								<HStack gap={2} flexWrap="wrap" align="center">
									<UserCircle2 size={20} aria-hidden="true" />
									{counterpartPath ? (
										<RouterLink to={counterpartPath} className="no-underline">
											<HStack
												gap={1.5}
												color="text.primary"
												_hover={{ color: "brand.solid", textDecoration: "underline" }}>
												<Heading size={{ base: "lg", md: "xl" }}>
													{counterpartName}
												</Heading>
												<ExternalLink size={16} aria-hidden="true" />
											</HStack>
										</RouterLink>
									) : (
										<Heading size={{ base: "lg", md: "xl" }} color="text.primary">
											{counterpartName}
										</Heading>
									)}
								</HStack>
							</Stack>

							<BookingStatusBadge status={status} />
						</HStack>

						<HStack
							bg="surface.muted"
							border="1px solid"
							borderColor="border.subtle"
							borderRadius="xl"
							px={4}
							py={3}
							gap={{ base: 3, md: 6 }}
							flexWrap="wrap">
							<HStack gap={2} color="text.secondary">
								<Calendar size={16} aria-hidden="true" />
								<Text fontSize="sm" fontWeight="700">
									{dateLabel}
								</Text>
							</HStack>
							<HStack gap={2} color="text.secondary">
								<Clock size={16} aria-hidden="true" />
								<Text fontSize="sm" fontWeight="700">
									{timeLabel}
									{durationHours > 0 ? ` (${durationHours}h)` : ""}
								</Text>
							</HStack>
							{booking.location_description && (
								<HStack gap={2} color="text.secondary">
									<MapPin size={16} aria-hidden="true" />
									<Text fontSize="sm" fontWeight="600">
										{booking.location_description}
									</Text>
								</HStack>
							)}
						</HStack>

						<BookingStatusTimeline status={status} />

						{booking.cancellation_reason && status === "CANCELADA" && (
							<Box
								p={3.5}
								bg="state.danger.bg"
								border="1px solid"
								borderColor="state.danger.border"
								borderRadius="xl">
								<Text fontSize="xs" fontWeight="700" color="state.danger.fg">
									Motivo do cancelamento: {booking.cancellation_reason}
								</Text>
							</Box>
						)}

						{actionError && (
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
									{actionError}
								</Text>
							</HStack>
						)}

						{(viewerIsInstructor && (isPending || isConfirmed)) || (!viewerIsInstructor && canCancel) ? (
							<HStack
								justify="flex-end"
								pt={3}
								borderTop="1px solid"
								borderColor="border.subtle"
								flexWrap="wrap"
								gap={2.5}>
								{viewerIsInstructor && isPending && confirmingStep === null && (
									<>
										<Button
											size="sm"
											variant="outline"
											colorPalette="red"
											disabled={busyAction !== null}
											onClick={() => setConfirmingStep("cancel")}>
											<X size={15} aria-hidden="true" />
											Recusar aula
										</Button>
										<Button
											size="sm"
											bg="brand.solid"
											color="text.inverse"
											_hover={{ bg: "brand.emphasized" }}
											loading={busyAction === "confirm"}
											disabled={busyAction !== null}
											onClick={() =>
												void runLifecycleAction(
													"confirm",
													() => bookingService.confirmBooking(booking.id, token!),
													"Não foi possível confirmar esta aula.",
												)
											}>
											<Check size={15} aria-hidden="true" />
											Confirmar aula
										</Button>
									</>
								)}

								{viewerIsInstructor && isConfirmed && confirmingStep === null && (
									<>
										<Button
											size="sm"
											variant="outline"
											colorPalette="red"
											disabled={busyAction !== null}
											onClick={() => setConfirmingStep("cancel")}>
											Cancelar aula
										</Button>
										<Button
											size="sm"
											bg="accent.solid"
											color="text.inverse"
											_hover={{ bg: "accent.emphasized" }}
											disabled={busyAction !== null}
											onClick={() => setConfirmingStep("complete")}>
											<CheckCheck size={15} aria-hidden="true" />
											Marcar como realizada
										</Button>
									</>
								)}

								{!viewerIsInstructor && canCancel && confirmingStep === null && (
									<Button
										size="sm"
										variant="outline"
										colorPalette="red"
										disabled={busyAction !== null}
										onClick={() => setConfirmingStep("cancel")}>
										Cancelar aula
									</Button>
								)}

								{confirmingStep === "complete" && (
									<HStack gap={2} flexWrap="wrap">
										<Text fontSize="xs" color="text.muted" fontWeight="600">
											Confirmar que a aula foi ministrada? Isso libera a avaliação mútua.
										</Text>
										<Button
											size="sm"
											variant="outline"
											disabled={busyAction !== null}
											onClick={() => setConfirmingStep(null)}>
											Voltar
										</Button>
										<Button
											size="sm"
											bg="accent.solid"
											color="text.inverse"
											_hover={{ bg: "accent.emphasized" }}
											loading={busyAction === "complete"}
											onClick={() =>
												void runLifecycleAction(
													"complete",
													() => bookingService.completeBooking(booking.id, token!),
													"Não foi possível concluir esta aula.",
												)
											}>
											Confirmar conclusão
										</Button>
									</HStack>
								)}

								{confirmingStep === "cancel" && (
									<HStack gap={2} flexWrap="wrap">
										<Text fontSize="xs" color="text.muted" fontWeight="600">
											{viewerIsInstructor
												? "Cancelar esta reserva?"
												: "Cancelar esta aula? Cancelamentos com menos de 24h aplicam bloqueio de 7 dias (RN04)."}
										</Text>
										<Button
											size="sm"
											variant="outline"
											disabled={busyAction !== null}
											onClick={() => setConfirmingStep(null)}>
											Voltar
										</Button>
										<Button
											size="sm"
											colorPalette="red"
											loading={busyAction === "cancel"}
											onClick={() =>
												void runLifecycleAction(
													"cancel",
													() =>
														bookingService.cancelBooking(
															booking.id,
															token!,
															viewerIsInstructor
																? "Cancelado pelo instrutor"
																: "Cancelado pelo Aluno",
														),
													"Não foi possível cancelar esta aula.",
												)
											}>
											Sim, cancelar
										</Button>
									</HStack>
								)}
							</HStack>
						) : null}
					</Stack>
				</Box>

				<Grid
					templateColumns={{ base: "1fr", lg: "minmax(0, 1.3fr) minmax(320px, 1fr)" }}
					gap={6}
					alignItems="start">
					<BookingMessagePanel
						bookingId={booking.id}
						bookingStatus={status}
						currentUserId={currentUserId}
						counterpartName={counterpartName}
						token={token}
					/>
					<BookingReviewPanel
						bookingId={booking.id}
						bookingStatus={status}
						currentUserId={currentUserId}
						counterpartName={counterpartName}
						isStudent={!viewerIsInstructor}
						token={token}
					/>
				</Grid>
			</Stack>
		</Container>
	);
}
