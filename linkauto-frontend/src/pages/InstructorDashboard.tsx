import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
	AlertTriangle,
	Calendar,
	Check,
	CheckCheck,
	Clock,
	ExternalLink,
	FileUp,
	MessageSquare,
	ShieldAlert,
	ShieldCheck,
	Star,
	Upload,
	X,
} from "lucide-react";
import {
	Badge,
	Box,
	Button,
	Container,
	Grid,
	Heading,
	HStack,
	SimpleGrid,
	Skeleton,
	Stack,
	Tabs,
	Text,
} from "@chakra-ui/react";

import { BookingStatusBadge } from "../components/BookingStatusBadge";
import { apiErrorMessage } from "../services/apiErrorMessage";
import { bookingService } from "../services/bookingService";
import { instructorService } from "../services/instructorService";
import { reviewService } from "../services/reviewService";
import type { ApiPublicReviewItem } from "../types/api.types";
import type { BookingStatus, InstructorBookingItem } from "../types/booking";
import type { DashboardRequest, InstructorStats } from "../types/session";

interface InstructorData {
	readonly name: string;
	readonly rating?: { readonly average: number; readonly count: number };
}

interface InstructorDashboardProps {
	readonly instructorData?: InstructorData;
	readonly instructorId?: string | undefined;
	readonly instructorSlug?: string | undefined;
	readonly detranStatus?: string | undefined;
	readonly token?: string | undefined;
	readonly requests?: DashboardRequest[];
	readonly onAccept?: (requestId: string) => Promise<void> | void;
	readonly onReject?: (requestId: string, reason?: string) => Promise<void> | void;
	readonly onBookingUpdated?: () => Promise<void> | void;
	readonly dashboardTitle?: string;
	readonly pendingLabel?: string;
	readonly instructorStats?: InstructorStats | undefined;
	readonly agenda?: ReactNode;
	readonly actionError?: string | null;
}

type LessonFilter = "ALL" | BookingStatus;

const LESSON_FILTERS: readonly { readonly value: LessonFilter; readonly label: string }[] = [
	{ value: "ALL", label: "Todas" },
	{ value: "CONFIRMADA", label: "Confirmadas" },
	{ value: "REALIZADA", label: "Realizadas" },
	{ value: "PENDENTE", label: "Pendentes" },
	{ value: "CANCELADA", label: "Canceladas" },
];

const DETRAN_STATUS_META: Record<
	string,
	{ readonly label: string; readonly bg: string; readonly color: string; readonly border: string }
> = {
	APROVADO: {
		label: "Credencial DETRAN aprovada",
		bg: "state.success.bg",
		color: "state.success.fg",
		border: "state.success.border",
	},
	PENDENTE: {
		label: "Documentação em análise",
		bg: "state.warning.bg",
		color: "state.warning.fg",
		border: "state.warning.border",
	},
	REJEITADO: {
		label: "Documentação recusada",
		bg: "state.danger.bg",
		color: "state.danger.fg",
		border: "state.danger.border",
	},
};

function KpiCard({
	label,
	value,
	hint,
	tone = "default",
}: {
	readonly label: string;
	readonly value: string | number;
	readonly hint: string;
	readonly tone?: "default" | "brand" | "accent" | "warning";
}) {
	const valueColor =
		tone === "brand"
			? "brand.solid"
			: tone === "accent"
				? "accent.emphasized"
				: tone === "warning"
					? "state.warning.fg"
					: "text.primary";

	return (
		<Box
			bg="surface.panel"
			border="1px solid"
			borderColor="border.default"
			borderRadius="2xl"
			p={5}>
			<Stack gap={1.5}>
				<Text
					fontSize="xs"
					fontWeight="700"
					textTransform="uppercase"
					letterSpacing="0.06em"
					color="text.muted">
					{label}
				</Text>
				<Text
					fontSize={{ base: "2xl", md: "3xl" }}
					fontWeight="800"
					lineHeight="1.1"
					color={valueColor}
					fontVariantNumeric="tabular-nums">
					{value}
				</Text>
				<Text fontSize="xs" color="text.secondary">
					{hint}
				</Text>
			</Stack>
		</Box>
	);
}

const formatReviewDate = (isoDate: string): string => {
	const parsed = new Date(isoDate);
	if (Number.isNaN(parsed.getTime())) return isoDate;
	return parsed.toLocaleDateString("pt-BR");
};

export default function InstructorDashboard({
	instructorData,
	instructorId,
	instructorSlug,
	detranStatus,
	token,
	requests = [],
	onAccept,
	onReject,
	onBookingUpdated,
	dashboardTitle = "Painel do Instrutor",
	pendingLabel = "Solicitações",
	instructorStats,
	agenda,
	actionError = null,
}: InstructorDashboardProps) {
	const [processingId, setProcessingId] = useState<string | null>(null);

	// Lesson history tab state
	const [lessonFilter, setLessonFilter] = useState<LessonFilter>("ALL");
	const [lessonsVersion, setLessonsVersion] = useState(0);
	const [lessons, setLessons] = useState<InstructorBookingItem[]>([]);
	const [loadedLessonsKey, setLoadedLessonsKey] = useState<string>("");
	const [lessonsError, setLessonsError] = useState<string | null>(null);
	const [confirmingCompleteId, setConfirmingCompleteId] = useState<string | null>(null);
	const [completingId, setCompletingId] = useState<string | null>(null);
	const [completeError, setCompleteError] = useState<string | null>(null);

	// Received reviews tab state
	const [reviews, setReviews] = useState<ApiPublicReviewItem[]>([]);
	const [loadedReviewsSlug, setLoadedReviewsSlug] = useState<string>("");
	const [reviewsError, setReviewsError] = useState<string | null>(null);

	// DETRAN document upload state (RF11)
	const [detranFile, setDetranFile] = useState<File | null>(null);
	const [criminalFile, setCriminalFile] = useState<File | null>(null);
	const [uploadingDocs, setUploadingDocs] = useState(false);
	const [uploadError, setUploadError] = useState<string | null>(null);
	const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

	const titleName = instructorData?.name ?? "LinkAuto";
	const rating = instructorData?.rating;
	const detranBadge = detranStatus ? DETRAN_STATUS_META[detranStatus] : undefined;

	const lessonsRequestKey = token ? `${token}:${lessonFilter}:${lessonsVersion}` : "";
	const loadingLessons = Boolean(lessonsRequestKey) && loadedLessonsKey !== lessonsRequestKey;

	const loadingReviews = Boolean(instructorSlug) && loadedReviewsSlug !== instructorSlug;

	useEffect(() => {
		if (!token) return;
		let active = true;
		const key = `${token}:${lessonFilter}:${lessonsVersion}`;
		bookingService
			.getInstructorBookings(token, lessonFilter === "ALL" ? undefined : lessonFilter)
			.then((data) => {
				if (active) {
					setLessons(data);
					setLessonsError(null);
				}
			})
			.catch((err) => {
				console.error("Error loading instructor bookings:", err);
				if (active) {
					setLessonsError(apiErrorMessage(err, "Não foi possível carregar suas aulas."));
				}
			})
			.finally(() => {
				if (active) setLoadedLessonsKey(key);
			});

		return () => {
			active = false;
		};
	}, [token, lessonFilter, lessonsVersion]);

	useEffect(() => {
		if (!instructorSlug) return;
		let active = true;
		reviewService
			.getInstructorReviews(instructorSlug)
			.then((data) => {
				if (active) {
					setReviews(data);
					setReviewsError(null);
				}
			})
			.catch((err) => {
				console.error("Error loading instructor reviews:", err);
				if (active) {
					setReviewsError(
						apiErrorMessage(err, "Não foi possível carregar as avaliações recebidas."),
					);
				}
			})
			.finally(() => {
				if (active) setLoadedReviewsSlug(instructorSlug);
			});

		return () => {
			active = false;
		};
	}, [instructorSlug]);

	const handleRequestAction = useCallback(
		async (
			action: ((requestId: string, reason?: string) => Promise<void> | void) | undefined,
			requestId: string,
		) => {
			if (!action) return;
			setProcessingId(requestId);
			try {
				await action(requestId);
				setLessonsVersion((v) => v + 1);
			} finally {
				setProcessingId(null);
			}
		},
		[],
	);

	const handleCompleteLesson = async (bookingId: string) => {
		if (!token) return;
		setCompletingId(bookingId);
		setCompleteError(null);
		try {
			await bookingService.completeBooking(bookingId, token);
			setConfirmingCompleteId(null);
			setLessonsVersion((v) => v + 1);
			if (onBookingUpdated) {
				await onBookingUpdated();
			}
		} catch (err) {
			console.error("Error completing booking:", err);
			setCompleteError(apiErrorMessage(err, "Não foi possível concluir esta aula."));
		} finally {
			setCompletingId(null);
		}
	};

	const handleUploadDocuments = async () => {
		if (!token || !instructorId || !detranFile || !criminalFile) {
			setUploadError("Selecione os dois documentos obrigatórios (PDF, JPG ou PNG).");
			return;
		}
		setUploadingDocs(true);
		setUploadError(null);
		setUploadSuccess(null);
		try {
			await instructorService.uploadDocuments(instructorId, detranFile, criminalFile, token);
			setUploadSuccess(
				"Documentos enviados com sucesso para validação administrativa. Após a análise, os arquivos são excluídos permanentemente (LGPD).",
			);
			setDetranFile(null);
			setCriminalFile(null);
		} catch (err) {
			console.error("Error uploading DETRAN documents:", err);
			setUploadError(
				apiErrorMessage(
					err,
					"Não foi possível enviar os documentos. Verifique o formato e o tamanho (máx. 10 MB).",
				),
			);
		} finally {
			setUploadingDocs(false);
		}
	};

	const needsDocumentSubmission =
		Boolean(detranStatus && detranStatus !== "APROVADO" && token && instructorId);

	return (
		<Container maxW="7xl" py={{ base: 6, md: 8 }}>
			<Stack gap={6}>
				<Box
					bg="surface.panel"
					border="1px solid"
					borderColor="border.default"
					borderRadius="2xl"
					p={{ base: 5, md: 7 }}>
					<HStack justify="space-between" align="start" flexWrap="wrap" gap={4}>
						<Stack gap={2}>
							<Text
								fontSize="xs"
								fontWeight="800"
								textTransform="uppercase"
								letterSpacing="0.08em"
								color="brand.solid">
								{dashboardTitle}
							</Text>
							<Heading size={{ base: "xl", md: "2xl" }} color="text.primary">
								{titleName}
							</Heading>
							<HStack gap={2.5} flexWrap="wrap" align="center">
								{detranBadge && (
									<HStack
										px={3}
										py={1}
										borderRadius="full"
										bg={detranBadge.bg}
										color={detranBadge.color}
										border="1px solid"
										borderColor={detranBadge.border}
										gap={1.5}>
										{detranStatus === "APROVADO" ? (
											<ShieldCheck size={14} aria-hidden="true" />
										) : (
											<ShieldAlert size={14} aria-hidden="true" />
										)}
										<Text fontSize="xs" fontWeight="700">
											{detranBadge.label}
										</Text>
									</HStack>
								)}
								{rating && (
									<HStack
										px={3}
										py={1}
										borderRadius="full"
										bg="surface.muted"
										border="1px solid"
										borderColor="border.subtle"
										gap={1.5}
										color="text.secondary">
										<Star size={14} aria-hidden="true" />
										<Text fontSize="xs" fontWeight="700" fontVariantNumeric="tabular-nums">
											{rating.count > 0
												? `${rating.average.toFixed(1)} (${rating.count} ${
														rating.count === 1 ? "avaliação" : "avaliações"
													})`
												: "Sem avaliações ainda"}
										</Text>
									</HStack>
								)}
							</HStack>
						</Stack>

						{instructorSlug && (
							<Button asChild variant="outline" size="sm">
								<RouterLink to={`/instructors/${instructorSlug}`}>
									Ver perfil público
									<ExternalLink size={15} aria-hidden="true" />
								</RouterLink>
							</Button>
						)}
					</HStack>
				</Box>

				<SimpleGrid columns={{ base: 2, lg: 4 }} gap={4}>
					<KpiCard
						label="Solicitações Pendentes"
						value={instructorStats?.pendingBookings ?? requests.length}
						hint="Aguardando sua confirmação"
						tone="warning"
					/>
					<KpiCard
						label="Aulas Realizadas"
						value={instructorStats?.totalLessons ?? 0}
						hint="Total concluído na plataforma"
						tone="accent"
					/>
					<KpiCard
						label="Horas Ministradas"
						value={`${instructorStats?.totalHours ?? 0}h`}
						hint="Carga horária registrada"
						tone="brand"
					/>
					<KpiCard
						label="Alunos Atendidos"
						value={instructorStats?.uniqueStudents ?? 0}
						hint="Condutores em formação"
					/>
				</SimpleGrid>

				{needsDocumentSubmission && (
					<Box
						bg="surface.panel"
						border="1px solid"
						borderColor="state.warning.border"
						borderRadius="2xl"
						p={{ base: 5, md: 6 }}>
						<Stack gap={4}>
							<HStack justify="space-between" align="start" flexWrap="wrap" gap={3}>
								<Stack gap={1}>
									<HStack gap={2} color="state.warning.fg">
										<FileUp size={18} aria-hidden="true" />
										<Heading size="md">
											Credenciamento DETRAN obrigatório
										</Heading>
									</HStack>
									<Text fontSize="sm" color="text.secondary">
										Seu perfil permanece oculto nas buscas até a aprovação administrativa (RN01).
										Envie sua credencial DETRAN e certidão de antecedentes criminais. Após a
										análise, os arquivos são excluídos permanentemente (LGPD).
									</Text>
								</Stack>
							</HStack>

							{uploadError && (
								<HStack
									p={3}
									bg="state.danger.bg"
									color="state.danger.fg"
									borderRadius="xl"
									border="1px solid"
									borderColor="state.danger.border"
									gap={2}
									role="alert">
									<AlertTriangle size={16} aria-hidden="true" />
									<Text fontSize="xs" fontWeight="700">
										{uploadError}
									</Text>
								</HStack>
							)}

							{uploadSuccess && (
								<HStack
									p={3}
									bg="state.success.bg"
									color="state.success.fg"
									borderRadius="xl"
									border="1px solid"
									borderColor="state.success.border"
									gap={2}>
									<CheckCheck size={16} aria-hidden="true" />
									<Text fontSize="xs" fontWeight="700">
										{uploadSuccess}
									</Text>
								</HStack>
							)}

							<Grid templateColumns={{ base: "1fr", md: "1fr 1fr" }} gap={4}>
								<Stack gap={1.5}>
									<Text as="label" fontSize="xs" fontWeight="700" color="text.primary">
										Credencial DETRAN (PDF, JPG ou PNG)
										<Box mt={1.5}>
											<input
												id="detran-credential-input"
												aria-label="Credencial DETRAN"
												type="file"
												accept=".pdf,image/jpeg,image/png"
												onChange={(e) => {
													const file = e.target.files?.[0] ?? null;
													setDetranFile(file);
												}}
											/>
										</Box>
									</Text>
									{detranFile && (
										<Text fontSize="xs" color="text.muted">
											Selecionado: {detranFile.name}
										</Text>
									)}
								</Stack>

								<Stack gap={1.5}>
									<Text as="label" fontSize="xs" fontWeight="700" color="text.primary">
										Certidão de Antecedentes Criminais (PDF, JPG ou PNG)
										<Box mt={1.5}>
											<input
												id="criminal-record-input"
												aria-label="Certidão de Antecedentes Criminais"
												type="file"
												accept=".pdf,image/jpeg,image/png"
												onChange={(e) => {
													const file = e.target.files?.[0] ?? null;
													setCriminalFile(file);
												}}
											/>
										</Box>
									</Text>
									{criminalFile && (
										<Text fontSize="xs" color="text.muted">
											Selecionado: {criminalFile.name}
										</Text>
									)}
								</Stack>
							</Grid>

							<HStack justify="flex-end">
								<Button
									size="sm"
									colorPalette="blue"
									loading={uploadingDocs}
									disabled={!detranFile || !criminalFile || uploadingDocs}
									onClick={() => void handleUploadDocuments()}>
									<Upload size={15} aria-hidden="true" />
									Enviar documentos para validação
								</Button>
							</HStack>
						</Stack>
					</Box>
				)}

				<Tabs.Root defaultValue="requests">
					<Stack gap={5}>
						<Tabs.List
							bg="surface.panel"
							border="1px solid"
							borderColor="border.default"
							borderRadius="2xl"
							p={1.5}
							gap={1.5}
							flexWrap="wrap">
							<Tabs.Trigger
								value="requests"
								px={4}
								py={2}
								borderRadius="xl"
								fontSize="sm"
								fontWeight="700"
								color="text.secondary"
								_selected={{
									bg: "brand.solid",
									color: "text.inverse",
								}}>
								{pendingLabel} ({requests.length})
							</Tabs.Trigger>
							<Tabs.Trigger
								value="lessons"
								px={4}
								py={2}
								borderRadius="xl"
								fontSize="sm"
								fontWeight="700"
								color="text.secondary"
								_selected={{
									bg: "brand.solid",
									color: "text.inverse",
								}}>
								Minhas Aulas
							</Tabs.Trigger>
							<Tabs.Trigger
								value="agenda"
								px={4}
								py={2}
								borderRadius="xl"
								fontSize="sm"
								fontWeight="700"
								color="text.secondary"
								_selected={{
									bg: "brand.solid",
									color: "text.inverse",
								}}>
								Minha Agenda
							</Tabs.Trigger>
							<Tabs.Trigger
								value="reviews"
								px={4}
								py={2}
								borderRadius="xl"
								fontSize="sm"
								fontWeight="700"
								color="text.secondary"
								_selected={{
									bg: "brand.solid",
									color: "text.inverse",
								}}>
								Avaliações Recebidas
							</Tabs.Trigger>
						</Tabs.List>

						<Tabs.Content value="requests">
							<Box
								bg="surface.panel"
								border="1px solid"
								borderColor="border.default"
								borderRadius="2xl"
								p={{ base: 5, md: 6 }}>
								<Stack gap={4}>
									<HStack justify="space-between" align="center" flexWrap="wrap" gap={2}>
										<Heading size="md" color="text.primary">
											{pendingLabel}
										</Heading>
										<Badge colorPalette="blue" variant="subtle" fontVariantNumeric="tabular-nums">
											{requests.length} pendentes
										</Badge>
									</HStack>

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
											<Text fontSize="sm" fontWeight="600">
												{actionError}
											</Text>
										</HStack>
									)}

									{requests.length === 0 ? (
										<Box
											p={6}
											bg="surface.muted"
											border="1px dashed"
											borderColor="border.default"
											borderRadius="xl"
											textAlign="center">
											<Text fontSize="sm" color="text.secondary">
												Nenhuma solicitação pendente no momento.
											</Text>
										</Box>
									) : (
										<Stack gap={3}>
											{requests.map((req) => (
												<Box
													key={req.id}
													bg="surface.muted"
													border="1px solid"
													borderColor="border.subtle"
													borderRadius="xl"
													p={4}>
													<HStack
														justify="space-between"
														align="center"
														flexWrap="wrap"
														gap={3}>
														<Stack gap={1.5}>
															<Text fontWeight="700" fontSize="md" color="text.primary">
																{req.name}
															</Text>
															<HStack gap={3} flexWrap="wrap" color="text.secondary" fontSize="xs">
																<HStack gap={1}>
																	<Calendar size={13} aria-hidden="true" />
																	<Text>{req.date}</Text>
																</HStack>
																<HStack gap={1}>
																	<Clock size={13} aria-hidden="true" />
																	<Text>{req.time}</Text>
																</HStack>
																<Text>{req.city}</Text>
															</HStack>
															{req.specialties && req.specialties.length > 0 && (
																<HStack gap={1.5} flexWrap="wrap">
																	{req.specialties.map((spec) => (
																		<Badge
																			key={spec}
																			size="sm"
																			variant="subtle"
																			colorPalette="blue">
																			{spec}
																		</Badge>
																	))}
																</HStack>
															)}
														</Stack>

														<HStack gap={2} flexWrap="wrap">
															<Button asChild size="sm" variant="outline">
																<RouterLink to={`/bookings/${req.id}`}>Detalhes</RouterLink>
															</Button>
															<Button
																size="sm"
																variant="outline"
																colorPalette="red"
																disabled={processingId === req.id}
																onClick={() => void handleRequestAction(onReject, req.id)}>
																<X size={14} aria-hidden="true" />
																Recusar
															</Button>
															<Button
																size="sm"
																colorPalette="green"
																loading={processingId === req.id}
																disabled={processingId === req.id}
																onClick={() => void handleRequestAction(onAccept, req.id)}>
																<Check size={14} aria-hidden="true" />
																Aceitar
															</Button>
														</HStack>
													</HStack>
												</Box>
											))}
										</Stack>
									)}
								</Stack>
							</Box>
						</Tabs.Content>

						<Tabs.Content value="lessons">
							<Box
								bg="surface.panel"
								border="1px solid"
								borderColor="border.default"
								borderRadius="2xl"
								p={{ base: 5, md: 6 }}>
								<Stack gap={4}>
									<HStack justify="space-between" align="center" flexWrap="wrap" gap={3}>
										<Heading size="md" color="text.primary">
											Minhas Aulas
										</Heading>
										<HStack gap={1.5} flexWrap="wrap">
											{LESSON_FILTERS.map((filter) => (
												<Button
													key={filter.value}
													size="xs"
													variant={lessonFilter === filter.value ? "solid" : "outline"}
													colorPalette={lessonFilter === filter.value ? "blue" : "gray"}
													onClick={() => setLessonFilter(filter.value)}>
													{filter.label}
												</Button>
											))}
										</HStack>
									</HStack>

									{lessonsError && (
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
											<Text fontSize="sm" fontWeight="600">
												{lessonsError}
											</Text>
										</HStack>
									)}

									{completeError && (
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
											<Text fontSize="sm" fontWeight="600">
												{completeError}
											</Text>
										</HStack>
									)}

									{!token ? (
										<Text fontSize="sm" color="text.secondary">
											Faça login como instrutor para visualizar seu histórico de aulas.
										</Text>
									) : loadingLessons ? (
										<Stack gap={3}>
											<Skeleton h="84px" borderRadius="xl" />
											<Skeleton h="84px" borderRadius="xl" />
										</Stack>
									) : lessons.length === 0 ? (
										<Box
											p={6}
											bg="surface.muted"
											border="1px dashed"
											borderColor="border.default"
											borderRadius="xl"
											textAlign="center">
											<Text fontSize="sm" color="text.secondary">
												Nenhuma aula encontrada para o filtro selecionado.
											</Text>
										</Box>
									) : (
										<Stack gap={3}>
											{lessons.map((item) => {
												const isConfirming = confirmingCompleteId === item.id;
												const isBusy = completingId === item.id;
												return (
													<Box
														key={item.id}
														bg="surface.muted"
														border="1px solid"
														borderColor="border.subtle"
														borderRadius="xl"
														p={4}>
														<HStack
															justify="space-between"
															align="start"
															flexWrap="wrap"
															gap={3}>
															<Stack gap={1.5}>
																<HStack gap={2.5} flexWrap="wrap" align="center">
																	{item.studentSlug ? (
																		<RouterLink
																			to={`/students/${item.studentSlug}`}
																			className="no-underline">
																			<Text
																				fontWeight="700"
																				fontSize="md"
																				color="text.primary"
																				_hover={{
																					color: "brand.solid",
																					textDecoration: "underline",
																				}}>
																				{item.studentName}
																			</Text>
																		</RouterLink>
																	) : (
																		<Text fontWeight="700" fontSize="md" color="text.primary">
																			{item.studentName}
																		</Text>
																	)}
																	<BookingStatusBadge status={item.status} />
																</HStack>
																<HStack
																	gap={3}
																	flexWrap="wrap"
																	fontSize="xs"
																	color="text.secondary">
																	<HStack gap={1}>
																		<Calendar size={13} aria-hidden="true" />
																		<Text>{item.dateLabel}</Text>
																	</HStack>
																	<HStack gap={1}>
																		<Clock size={13} aria-hidden="true" />
																		<Text>{item.timeLabel}</Text>
																	</HStack>
																	{item.locationDescription && (
																		<Text>{item.locationDescription}</Text>
																	)}
																</HStack>
																{item.status === "CANCELADA" && item.cancellationReason && (
																	<Text fontSize="xs" color="state.danger.fg">
																		Motivo: {item.cancellationReason}
																	</Text>
																)}
															</Stack>

															<HStack gap={2} flexWrap="wrap">
																{item.status === "CONFIRMADA" && (
																	<>
																		<Button asChild size="sm" variant="outline">
																			<RouterLink to={`/bookings/${item.id}`}>
																				<MessageSquare size={14} aria-hidden="true" />
																				Abrir chat
																			</RouterLink>
																		</Button>
																		{isConfirming ? (
																			<>
																				<Button
																					size="sm"
																					colorPalette="green"
																					loading={isBusy}
																					disabled={isBusy}
																					onClick={() => void handleCompleteLesson(item.id)}>
																					<CheckCheck size={14} aria-hidden="true" />
																					Confirmar conclusão
																				</Button>
																				<Button
																					size="sm"
																					variant="ghost"
																					disabled={isBusy}
																					onClick={() => setConfirmingCompleteId(null)}>
																					Voltar
																				</Button>
																			</>
																		) : (
																			<Button
																				size="sm"
																				colorPalette="green"
																				onClick={() => setConfirmingCompleteId(item.id)}>
																				<CheckCheck size={14} aria-hidden="true" />
																				Marcar como realizada
																			</Button>
																		)}
																	</>
																)}

																{item.status === "REALIZADA" && (
																	<Button asChild size="sm" colorPalette="blue" variant="outline">
																		<RouterLink to={`/bookings/${item.id}`}>
																			<Star size={14} aria-hidden="true" />
																			Avaliar aluno / Detalhes
																		</RouterLink>
																	</Button>
																)}

																{(item.status === "PENDENTE" || item.status === "CANCELADA") && (
																	<Button asChild size="sm" variant="outline">
																		<RouterLink to={`/bookings/${item.id}`}>
																			Ver detalhes
																		</RouterLink>
																	</Button>
																)}
															</HStack>
														</HStack>
													</Box>
												);
											})}
										</Stack>
									)}
								</Stack>
							</Box>
						</Tabs.Content>

						<Tabs.Content value="agenda">
							<Box
								bg="surface.panel"
								border="1px solid"
								borderColor="border.default"
								borderRadius="2xl"
								p={{ base: 5, md: 6 }}>
								{agenda ? (
									agenda
								) : (
									<Text fontSize="sm" color="text.secondary">
										Agenda de horários indisponível no momento.
									</Text>
								)}
							</Box>
						</Tabs.Content>

						<Tabs.Content value="reviews">
							<Box
								bg="surface.panel"
								border="1px solid"
								borderColor="border.default"
								borderRadius="2xl"
								p={{ base: 5, md: 6 }}>
								<Stack gap={4}>
									<Heading size="md" color="text.primary">
										Avaliações Recebidas
									</Heading>

									{reviewsError && (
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
											<Text fontSize="sm" fontWeight="600">
												{reviewsError}
											</Text>
										</HStack>
									)}

									{!instructorSlug ? (
										<Text fontSize="sm" color="text.secondary">
											Seu perfil público receberá avaliações assim que houver aulas concluídas.
										</Text>
									) : loadingReviews ? (
										<Stack gap={3}>
											<Skeleton h="76px" borderRadius="xl" />
											<Skeleton h="76px" borderRadius="xl" />
										</Stack>
									) : reviews.length === 0 ? (
										<Box
											p={6}
											bg="surface.muted"
											border="1px dashed"
											borderColor="border.default"
											borderRadius="xl"
											textAlign="center">
											<Text fontSize="sm" color="text.secondary">
												Nenhuma avaliação recebida até o momento.
											</Text>
										</Box>
									) : (
										<Stack gap={3}>
											{reviews.map((rev) => (
												<Box
													key={rev.id}
													bg="surface.muted"
													border="1px solid"
													borderColor="border.subtle"
													borderRadius="xl"
													p={4}>
													<Stack gap={2}>
														<HStack justify="space-between" align="center" flexWrap="wrap" gap={2}>
															<RouterLink
																to={`/students/${rev.reviewer.slug}`}
																className="no-underline">
																<Text
																	fontSize="sm"
																	fontWeight="700"
																	color="text.primary"
																	_hover={{
																		color: "brand.solid",
																		textDecoration: "underline",
																	}}>
																	{rev.reviewer.full_name}
																</Text>
															</RouterLink>
															<HStack gap={2}>
																<Badge colorPalette="yellow" variant="subtle">
																	★ {rev.rating}/5
																</Badge>
																<Text fontSize="xs" color="text.muted">
																	{formatReviewDate(rev.created_at)}
																</Text>
															</HStack>
														</HStack>
														<Text fontSize="sm" color="text.secondary">
															{rev.comment || "Sem comentário adicional."}
														</Text>
													</Stack>
												</Box>
											))}
										</Stack>
									)}
								</Stack>
							</Box>
						</Tabs.Content>
					</Stack>
				</Tabs.Root>
			</Stack>
		</Container>
	);
}
