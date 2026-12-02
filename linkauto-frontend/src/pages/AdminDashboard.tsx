import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
	AlertTriangle,
	Calendar,
	Check,
	CheckCheck,
	Clock,
	Copy,
	ExternalLink,
	FileSearch,
	KeyRound,
	Play,
	ShieldAlert,
	ShieldCheck,
	X,
} from "lucide-react";
import {
	Badge,
	Box,
	Button,
	chakra,
	Container,
	Heading,
	HStack,
	SimpleGrid,
	Skeleton,
	Stack,
	Tabs,
	Text,
	Textarea,
} from "@chakra-ui/react";

import { BookingStatusBadge } from "../components/BookingStatusBadge";
import {
	adminService,
	type AdminInstructorDocumentBundle,
	type BookingJobName,
	type BookingJobSummary,
	type PasswordResetLinkResult,
} from "../services/adminService";
import { apiErrorMessage } from "../services/apiErrorMessage";
import { formatDateLabel, formatTimeLabel } from "../services/bookingService";
import type { ApiBookingResource } from "../types/api.types";
import type { BookingStatus } from "../types/booking";
import type { AdminStats, DashboardRequest, UserAccount } from "../types/session";

interface AdminDashboardProps {
	readonly adminName?: string;
	readonly token?: string | undefined;
	readonly requests?: DashboardRequest[];
	readonly pendingTotal?: number;
	readonly adminStats?: AdminStats | undefined;
	readonly actionError?: string | null;
	readonly onApprove?: (instructorId: string) => Promise<void> | void;
	readonly onReject?: (instructorId: string, reason?: string) => Promise<void> | void;
	readonly onStatsRefresh?: () => Promise<void> | void;
}

type DirectoryFilter = "ALL" | "APROVADO" | "PENDENTE" | "REJEITADO";
type AdminBookingFilter = "ALL" | BookingStatus;

const DIRECTORY_FILTERS: readonly { readonly value: DirectoryFilter; readonly label: string }[] = [
	{ value: "ALL", label: "Todos" },
	{ value: "APROVADO", label: "Aprovados" },
	{ value: "PENDENTE", label: "Pendentes" },
	{ value: "REJEITADO", label: "Rejeitados" },
];

const BOOKING_FILTERS: readonly { readonly value: AdminBookingFilter; readonly label: string }[] = [
	{ value: "ALL", label: "Todas" },
	{ value: "PENDENTE", label: "Pendentes" },
	{ value: "CONFIRMADA", label: "Confirmadas" },
	{ value: "REALIZADA", label: "Realizadas" },
	{ value: "CANCELADA", label: "Canceladas" },
];

const OVERRIDE_STATUS_OPTIONS: readonly { readonly value: BookingStatus; readonly label: string }[] = [
	{ value: "PENDENTE", label: "Pendente" },
	{ value: "CONFIRMADA", label: "Confirmada" },
	{ value: "REALIZADA", label: "Realizada" },
	{ value: "CANCELADA", label: "Cancelada" },
];

const DETRAN_BADGE_STYLES: Record<
	string,
	{ readonly label: string; readonly bg: string; readonly color: string; readonly border: string }
> = {
	APROVADO: {
		label: "Aprovado",
		bg: "state.success.bg",
		color: "state.success.fg",
		border: "state.success.border",
	},
	PENDENTE: {
		label: "Pendente",
		bg: "state.warning.bg",
		color: "state.warning.fg",
		border: "state.warning.border",
	},
	REJEITADO: {
		label: "Rejeitado",
		bg: "state.danger.bg",
		color: "state.danger.fg",
		border: "state.danger.border",
	},
};

function AdminKpiCard({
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

export default function AdminDashboard({
	adminName = "Admin LinkAuto",
	token,
	requests = [],
	pendingTotal,
	adminStats,
	actionError = null,
	onApprove,
	onReject,
	onStatsRefresh,
}: AdminDashboardProps) {
	const [processingId, setProcessingId] = useState<string | null>(null);
	const [rejectingId, setRejectingId] = useState<string | null>(null);
	const [rejectReason, setRejectReason] = useState("");
	const [docsByInstructor, setDocsByInstructor] = useState<
		Record<string, AdminInstructorDocumentBundle[]>
	>({});
	const [loadingDocsId, setLoadingDocsId] = useState<string | null>(null);
	const [docsError, setDocsError] = useState<string | null>(null);

	// Directory tab state
	const [directoryFilter, setDirectoryFilter] = useState<DirectoryFilter>("ALL");
	const [directoryVersion, setDirectoryVersion] = useState(0);
	const [directoryItems, setDirectoryItems] = useState<UserAccount[]>([]);
	const [loadedDirectoryKey, setLoadedDirectoryKey] = useState("");
	const [directoryError, setDirectoryError] = useState<string | null>(null);
	const [resetLinkByUser, setResetLinkByUser] = useState<Record<string, PasswordResetLinkResult>>(
		{},
	);
	const [issuingResetUserId, setIssuingResetUserId] = useState<string | null>(null);
	const [copiedUserId, setCopiedUserId] = useState<string | null>(null);

	// Operations & bookings tab state
	const [bookingFilter, setBookingFilter] = useState<AdminBookingFilter>("ALL");
	const [bookingsVersion, setBookingsVersion] = useState(0);
	const [adminBookings, setAdminBookings] = useState<ApiBookingResource[]>([]);
	const [loadedBookingsKey, setLoadedBookingsKey] = useState("");
	const [bookingsError, setBookingsError] = useState<string | null>(null);
	const [runningJob, setRunningJob] = useState<BookingJobName | null>(null);
	const [lastJobSummary, setLastJobSummary] = useState<{
		readonly label: string;
		readonly summary: BookingJobSummary;
	} | null>(null);
	const [jobError, setJobError] = useState<string | null>(null);

	// Audited status override form state
	const [editingBookingId, setEditingBookingId] = useState<string | null>(null);
	const [overrideStatus, setOverrideStatus] = useState<BookingStatus>("REALIZADA");
	const [overrideReason, setOverrideReason] = useState("");
	const [savingOverride, setSavingOverride] = useState(false);
	const [overrideError, setOverrideError] = useState<string | null>(null);

	const directoryRequestKey = token ? `${token}:${directoryFilter}:${directoryVersion}` : "";
	const loadingDirectory = Boolean(directoryRequestKey) && loadedDirectoryKey !== directoryRequestKey;

	const bookingsRequestKey = token ? `${token}:${bookingFilter}:${bookingsVersion}` : "";
	const loadingBookings = Boolean(bookingsRequestKey) && loadedBookingsKey !== bookingsRequestKey;

	useEffect(() => {
		if (!token) return;
		let active = true;
		const key = `${token}:${directoryFilter}:${directoryVersion}`;
		adminService
			.getInstructors(token, directoryFilter === "ALL" ? undefined : directoryFilter)
			.then((page) => {
				if (active) {
					setDirectoryItems(page.items);
					setDirectoryError(null);
				}
			})
			.catch((err) => {
				console.error("Error loading admin instructors directory:", err);
				if (active) {
					setDirectoryError(
						apiErrorMessage(err, "Não foi possível carregar o diretório de instrutores."),
					);
				}
			})
			.finally(() => {
				if (active) setLoadedDirectoryKey(key);
			});

		return () => {
			active = false;
		};
	}, [token, directoryFilter, directoryVersion]);

	useEffect(() => {
		if (!token) return;
		let active = true;
		const key = `${token}:${bookingFilter}:${bookingsVersion}`;
		adminService
			.getAdminBookings(token, bookingFilter === "ALL" ? undefined : bookingFilter)
			.then((page) => {
				if (active) {
					setAdminBookings(page.items);
					setBookingsError(null);
				}
			})
			.catch((err) => {
				console.error("Error loading admin bookings:", err);
				if (active) {
					setBookingsError(
						apiErrorMessage(err, "Não foi possível carregar as reservas administrativas."),
					);
				}
			})
			.finally(() => {
				if (active) setLoadedBookingsKey(key);
			});

		return () => {
			active = false;
		};
	}, [token, bookingFilter, bookingsVersion]);

	const handleInspectDocuments = async (instructorId: string) => {
		if (!token) return;
		setLoadingDocsId(instructorId);
		setDocsError(null);
		try {
			const bundles = await adminService.getInstructorDocuments(instructorId, token);
			setDocsByInstructor((prev) => ({ ...prev, [instructorId]: bundles }));
		} catch (err) {
			console.error("Error loading instructor documents:", err);
			setDocsError(
				apiErrorMessage(err, "Não foi possível carregar os documentos do instrutor."),
			);
		} finally {
			setLoadingDocsId(null);
		}
	};

	const handleApprove = async (instructorId: string) => {
		if (!onApprove) return;
		setProcessingId(instructorId);
		try {
			await onApprove(instructorId);
			setDirectoryVersion((v) => v + 1);
		} finally {
			setProcessingId(null);
		}
	};

	const handleConfirmReject = async (instructorId: string) => {
		if (!onReject || rejectReason.trim().length < 3) return;
		setProcessingId(instructorId);
		try {
			await onReject(instructorId, rejectReason.trim());
			setRejectingId(null);
			setRejectReason("");
			setDirectoryVersion((v) => v + 1);
		} finally {
			setProcessingId(null);
		}
	};

	const handleIssueResetLink = async (userId: string) => {
		if (!token) return;
		setIssuingResetUserId(userId);
		setDirectoryError(null);
		try {
			const result = await adminService.issuePasswordResetLink(userId, token);
			setResetLinkByUser((prev) => ({ ...prev, [userId]: result }));
		} catch (err) {
			console.error("Error issuing password reset link:", err);
			setDirectoryError(
				apiErrorMessage(err, "Não foi possível gerar o link de redefinição de senha."),
			);
		} finally {
			setIssuingResetUserId(null);
		}
	};

	const handleCopyResetLink = async (userId: string, url: string) => {
		try {
			await navigator.clipboard?.writeText(url);
			setCopiedUserId(userId);
		} catch {
			// Fallback silently if clipboard permission is unavailable
		}
	};

	const handleRunJob = async (job: BookingJobName, label: string) => {
		if (!token) return;
		setRunningJob(job);
		setJobError(null);
		try {
			const summary = await adminService.runBookingJob(job, token);
			setLastJobSummary({ label, summary });
			setBookingsVersion((v) => v + 1);
			if (onStatsRefresh) {
				await onStatsRefresh();
			}
		} catch (err) {
			console.error(`Error running job ${job}:`, err);
			setJobError(apiErrorMessage(err, `Falha ao executar rotina "${label}".`));
		} finally {
			setRunningJob(null);
		}
	};

	const handleOverrideSubmit = async (bookingId: string) => {
		if (!token || overrideReason.trim().length < 5) return;
		setSavingOverride(true);
		setOverrideError(null);
		try {
			await adminService.overrideBookingStatus(
				bookingId,
				overrideStatus,
				overrideReason.trim(),
				token,
			);
			setEditingBookingId(null);
			setOverrideReason("");
			setBookingsVersion((v) => v + 1);
			if (onStatsRefresh) {
				await onStatsRefresh();
			}
		} catch (err) {
			console.error("Error overriding booking status:", err);
			setOverrideError(
				apiErrorMessage(err, "Não foi possível sobrescrever o status desta reserva."),
			);
		} finally {
			setSavingOverride(false);
		}
	};

	const totalPendingDisplay = pendingTotal ?? adminStats?.pendingInstructors ?? requests.length;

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
								Painel Administrativo
							</Text>
							<Heading size={{ base: "xl", md: "2xl" }} color="text.primary">
								{adminName}
							</Heading>
							<HStack gap={2.5} flexWrap="wrap">
								<HStack
									px={3}
									py={1}
									borderRadius="full"
									bg="surface.info"
									color="brand.emphasized"
									border="1px solid"
									borderColor="border.subtle"
									gap={1.5}>
									<ShieldCheck size={14} aria-hidden="true" />
									<Text fontSize="xs" fontWeight="700">
										Gestão & Conformidade DETRAN
									</Text>
								</HStack>
							</HStack>
						</Stack>
					</HStack>
				</Box>

				<SimpleGrid columns={{ base: 2, lg: 4 }} gap={4}>
					<AdminKpiCard
						label="Instrutores Pendentes"
						value={totalPendingDisplay}
						hint="Aguardando validação DETRAN"
						tone="warning"
					/>
					<AdminKpiCard
						label="Instrutores Aprovados"
						value={adminStats?.approvedInstructors ?? 0}
						hint="Ativos nas buscas públicas"
						tone="accent"
					/>
					<AdminKpiCard
						label="Alunos Cadastrados"
						value={adminStats?.totalStudents ?? 0}
						hint="Base ativa de aprendizes"
						tone="brand"
					/>
					<AdminKpiCard
						label="Reservas Registradas"
						value={adminStats?.totalBookings ?? 0}
						hint="Volume total na plataforma"
					/>
				</SimpleGrid>

				<Tabs.Root defaultValue="validation">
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
								value="validation"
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
								Validação DETRAN ({requests.length})
							</Tabs.Trigger>
							<Tabs.Trigger
								value="directory"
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
								Diretório de Instrutores
							</Tabs.Trigger>
							<Tabs.Trigger
								value="operations"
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
								Operações & Reservas
							</Tabs.Trigger>
						</Tabs.List>

						<Tabs.Content value="validation">
							<Box
								bg="surface.panel"
								border="1px solid"
								borderColor="border.default"
								borderRadius="2xl"
								p={{ base: 5, md: 6 }}>
								<Stack gap={4}>
									<HStack justify="space-between" align="center" flexWrap="wrap" gap={2}>
										<Heading size="md" color="text.primary">
											Instrutores Pendentes
										</Heading>
										<Badge
											colorPalette="yellow"
											variant="subtle"
											fontVariantNumeric="tabular-nums">
											{totalPendingDisplay} na fila
										</Badge>
									</HStack>

									<HStack
										p={3.5}
										bg="state.warning.bg"
										color="state.warning.fg"
										borderRadius="xl"
										border="1px solid"
										borderColor="state.warning.border"
										gap={2.5}
										align="start">
										<ShieldAlert size={18} aria-hidden="true" />
										<Text fontSize="xs" fontWeight="600">
											Privacidade LGPD: após aprovar ou recusar um instrutor, os documentos
											enviados são excluídos permanentemente do armazenamento.
										</Text>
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

									{docsError && (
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
												{docsError}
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
												Nenhum instrutor aguardando análise no momento.
											</Text>
										</Box>
									) : (
										<Stack gap={3}>
											{requests.map((req) => {
												const docBundles = docsByInstructor[req.id];
												const isRejecting = rejectingId === req.id;
												const isBusy = processingId === req.id;

												return (
													<Box
														key={req.id}
														bg="surface.muted"
														border="1px solid"
														borderColor="border.subtle"
														borderRadius="xl"
														p={4}>
														<Stack gap={3.5}>
															<HStack
																justify="space-between"
																align="start"
																flexWrap="wrap"
																gap={3}>
																<Stack gap={1.5}>
																	<Text fontWeight="700" fontSize="md" color="text.primary">
																		{req.name}
																	</Text>
																	<Text fontSize="xs" color="text.secondary">
																		{req.city}
																	</Text>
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
																	{token && (
																		<Button
																			size="sm"
																			variant="outline"
																			loading={loadingDocsId === req.id}
																			onClick={() => void handleInspectDocuments(req.id)}>
																			<FileSearch size={14} aria-hidden="true" />
																			Inspecionar documentos
																		</Button>
																	)}
																	<Button
																		size="sm"
																		variant="outline"
																		colorPalette="red"
																		disabled={isBusy}
																		onClick={() => {
																			setRejectingId(req.id);
																			setRejectReason("");
																		}}>
																		<X size={14} aria-hidden="true" />
																		Recusar
																	</Button>
																	<Button
																		size="sm"
																		colorPalette="green"
																		loading={isBusy}
																		disabled={isBusy}
																		onClick={() => void handleApprove(req.id)}>
																		<Check size={14} aria-hidden="true" />
																		Aprovar
																	</Button>
																</HStack>
															</HStack>

															{docBundles !== undefined && (
																<Box
																	bg="surface.panel"
																	border="1px solid"
																	borderColor="border.default"
																	borderRadius="lg"
																	p={3.5}>
																	{docBundles.length === 0 ? (
																		<Text fontSize="xs" color="text.secondary">
																			Nenhum documento enviado pelo instrutor até o momento.
																		</Text>
																	) : (
																		<Stack gap={2.5}>
																			{docBundles.map((bundle) => (
																				<HStack
																					key={bundle.id}
																					justify="space-between"
																					align="center"
																					flexWrap="wrap"
																					gap={2.5}>
																					<Stack gap={0.5}>
																						<Text
																							fontSize="xs"
																							fontWeight="700"
																							color="text.primary">
																							Status da remessa: {bundle.review_status}
																						</Text>
																						<Text fontSize="xs" color="text.muted">
																							Links assinados válidos por{" "}
																							{Math.max(1, Math.round(bundle.expires_in / 60))} min
																						</Text>
																					</Stack>
																					<HStack gap={2} flexWrap="wrap">
																						{bundle.detran_credential && (
																							<Button asChild size="xs" variant="outline">
																								<a
																									href={bundle.detran_credential.url}
																									target="_blank"
																									rel="noopener noreferrer">
																									Abrir Credencial DETRAN
																									<ExternalLink size={12} aria-hidden="true" />
																								</a>
																							</Button>
																						)}
																						{bundle.criminal_record && (
																							<Button asChild size="xs" variant="outline">
																								<a
																									href={bundle.criminal_record.url}
																									target="_blank"
																									rel="noopener noreferrer">
																									Abrir Antecedentes Criminais
																									<ExternalLink size={12} aria-hidden="true" />
																								</a>
																							</Button>
																						)}
																					</HStack>
																				</HStack>
																			))}
																		</Stack>
																	)}
																</Box>
															)}

															{isRejecting && (
																<Box
																	bg="surface.panel"
																	border="1px solid"
																	borderColor="state.danger.border"
																	borderRadius="lg"
																	p={3.5}>
																	<Stack gap={2.5}>
																		<Text fontSize="xs" fontWeight="700" color="state.danger.fg">
																			Motivo da recusa (enviado por e-mail ao instrutor)
																		</Text>
																		<Textarea
																			size="sm"
																			rows={2}
																			aria-label="Motivo da recusa"
																			placeholder="Informe o motivo da recusa (mínimo 3 caracteres)..."
																			value={rejectReason}
																			onChange={(e) => setRejectReason(e.target.value)}
																		/>
																		<HStack justify="flex-end" gap={2}>
																			<Button
																				size="xs"
																				variant="ghost"
																				onClick={() => {
																					setRejectingId(null);
																					setRejectReason("");
																				}}>
																				Cancelar
																			</Button>
																			<Button
																				size="xs"
																				colorPalette="red"
																				loading={isBusy}
																				disabled={rejectReason.trim().length < 3 || isBusy}
																				onClick={() => void handleConfirmReject(req.id)}>
																				Confirmar Recusa
																			</Button>
																		</HStack>
																	</Stack>
																</Box>
															)}
														</Stack>
													</Box>
												);
											})}
										</Stack>
									)}
								</Stack>
							</Box>
						</Tabs.Content>

						<Tabs.Content value="directory">
							<Box
								bg="surface.panel"
								border="1px solid"
								borderColor="border.default"
								borderRadius="2xl"
								p={{ base: 5, md: 6 }}>
								<Stack gap={4}>
									<HStack justify="space-between" align="center" flexWrap="wrap" gap={3}>
										<Heading size="md" color="text.primary">
											Diretório de Instrutores
										</Heading>
										<HStack gap={1.5} flexWrap="wrap">
											{DIRECTORY_FILTERS.map((filter) => (
												<Button
													key={filter.value}
													size="xs"
													variant={directoryFilter === filter.value ? "solid" : "outline"}
													colorPalette={directoryFilter === filter.value ? "blue" : "gray"}
													onClick={() => setDirectoryFilter(filter.value)}>
													{filter.label}
												</Button>
											))}
										</HStack>
									</HStack>

									{directoryError && (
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
												{directoryError}
											</Text>
										</HStack>
									)}

									{!token ? (
										<Text fontSize="sm" color="text.secondary">
											Autentique-se como administrador para visualizar os instrutores.
										</Text>
									) : loadingDirectory ? (
										<Stack gap={3}>
											<Skeleton h="76px" borderRadius="xl" />
											<Skeleton h="76px" borderRadius="xl" />
										</Stack>
									) : directoryItems.length === 0 ? (
										<Box
											p={6}
											bg="surface.muted"
											border="1px dashed"
											borderColor="border.default"
											borderRadius="xl"
											textAlign="center">
											<Text fontSize="sm" color="text.secondary">
												Nenhum instrutor encontrado para este filtro.
											</Text>
										</Box>
									) : (
										<Stack gap={3}>
											{directoryItems.map((account) => {
												const profile = account.instructor_profile;
												const statusKey = profile?.detran_status ?? "PENDENTE";
												const badgeStyle = DETRAN_BADGE_STYLES[statusKey] ?? {
													label: statusKey,
													bg: "surface.panel",
													color: "text.secondary",
													border: "border.default",
												};
												const resetResult = resetLinkByUser[account.id];
												const place = [profile?.city, profile?.state]
													.filter(Boolean)
													.join(" - ");

												return (
													<Box
														key={account.id}
														bg="surface.muted"
														border="1px solid"
														borderColor="border.subtle"
														borderRadius="xl"
														p={4}>
														<Stack gap={3}>
															<HStack
																justify="space-between"
																align="start"
																flexWrap="wrap"
																gap={3}>
																<Stack gap={1}>
																	<HStack gap={2.5} flexWrap="wrap" align="center">
																		<Text fontWeight="700" fontSize="md" color="text.primary">
																			{profile?.full_name || account.email}
																		</Text>
																		<Box
																			px={2.5}
																			py={0.5}
																			borderRadius="full"
																			bg={badgeStyle.bg}
																			color={badgeStyle.color}
																			border="1px solid"
																			borderColor={badgeStyle.border}>
																			<Text fontSize="xs" fontWeight="700">
																				{badgeStyle.label}
																			</Text>
																		</Box>
																	</HStack>
																	<Text fontSize="xs" color="text.secondary">
																		{account.email}
																		{place ? ` · ${place}` : ""}
																	</Text>
																</Stack>

																<HStack gap={2} flexWrap="wrap">
																	{statusKey === "APROVADO" && profile?.slug && (
																		<Button asChild size="xs" variant="outline">
																			<RouterLink to={`/instructors/${profile.slug}`}>
																				Perfil público
																				<ExternalLink size={12} aria-hidden="true" />
																			</RouterLink>
																		</Button>
																	)}
																	<Button
																		size="xs"
																		variant="outline"
																		loading={issuingResetUserId === account.id}
																		onClick={() => void handleIssueResetLink(account.id)}>
																		<KeyRound size={13} aria-hidden="true" />
																		Gerar link de redefinição
																	</Button>
																</HStack>
															</HStack>

															{resetResult && (
																<Box
																	bg="surface.panel"
																	border="1px solid"
																	borderColor="border.default"
																	borderRadius="lg"
																	p={3}>
																	<HStack
																		justify="space-between"
																		align="center"
																		flexWrap="wrap"
																		gap={2}>
																		<Stack gap={0.5} flex={1} minW="220px">
																			<Text
																				fontSize="xs"
																				fontWeight="700"
																				color="text.primary">
																				Link de redefinição gerado:
																			</Text>
																			<Text
																				fontSize="xs"
																				color="brand.solid"
																				wordBreak="break-all">
																				{resetResult.reset_url}
																			</Text>
																		</Stack>
																		<Button
																			size="xs"
																			variant="outline"
																			onClick={() =>
																				void handleCopyResetLink(
																					account.id,
																					resetResult.reset_url,
																				)
																			}>
																			{copiedUserId === account.id ? (
																				<>
																					<Check size={12} aria-hidden="true" />
																					Copiado
																				</>
																			) : (
																				<>
																					<Copy size={12} aria-hidden="true" />
																					Copiar link
																				</>
																			)}
																		</Button>
																	</HStack>
																</Box>
															)}
														</Stack>
													</Box>
												);
											})}
										</Stack>
									)}
								</Stack>
							</Box>
						</Tabs.Content>

						<Tabs.Content value="operations">
							<Stack gap={5}>
								<Box
									bg="surface.panel"
									border="1px solid"
									borderColor="border.default"
									borderRadius="2xl"
									p={{ base: 5, md: 6 }}>
									<Stack gap={4}>
										<Heading size="md" color="text.primary">
											Rotinas Automáticas de Agendamento
										</Heading>
										<HStack gap={3} flexWrap="wrap">
											<Button
												size="sm"
												variant="outline"
												colorPalette="green"
												loading={runningJob === "booking-completion"}
												disabled={!token || runningJob !== null}
												onClick={() =>
													void handleRunJob(
														"booking-completion",
														"Executar conclusão automática",
													)
												}>
												<Play size={14} aria-hidden="true" />
												Executar conclusão automática
											</Button>
											<Button
												size="sm"
												variant="outline"
												colorPalette="orange"
												loading={runningJob === "booking-timeout"}
												disabled={!token || runningJob !== null}
												onClick={() =>
													void handleRunJob(
														"booking-timeout",
														"Executar expiração de pendentes",
													)
												}>
												<Play size={14} aria-hidden="true" />
												Executar expiração de pendentes
											</Button>
											<Button
												size="sm"
												variant="outline"
												colorPalette="blue"
												loading={runningJob === "booking-reminder"}
												disabled={!token || runningJob !== null}
												onClick={() =>
													void handleRunJob(
														"booking-reminder",
														"Executar envio de lembretes",
													)
												}>
												<Play size={14} aria-hidden="true" />
												Executar envio de lembretes
											</Button>
										</HStack>

										{jobError && (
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
													{jobError}
												</Text>
											</HStack>
										)}

										{lastJobSummary && (
											<HStack
												p={3.5}
												bg="state.success.bg"
												color="state.success.fg"
												borderRadius="xl"
												border="1px solid"
												borderColor="state.success.border"
												gap={2}>
												<CheckCheck size={16} aria-hidden="true" />
												<Text fontSize="xs" fontWeight="700">
													{lastJobSummary.label}: {lastJobSummary.summary.processed}{" "}
													reservas processadas ({lastJobSummary.summary.failed} falhas).
												</Text>
											</HStack>
										)}
									</Stack>
								</Box>

								<Box
									bg="surface.panel"
									border="1px solid"
									borderColor="border.default"
									borderRadius="2xl"
									p={{ base: 5, md: 6 }}>
									<Stack gap={4}>
										<HStack justify="space-between" align="center" flexWrap="wrap" gap={3}>
											<Heading size="md" color="text.primary">
												Auditoria e Sobrescrita de Reservas
											</Heading>
											<HStack gap={1.5} flexWrap="wrap">
												{BOOKING_FILTERS.map((filter) => (
													<Button
														key={filter.value}
														size="xs"
														variant={bookingFilter === filter.value ? "solid" : "outline"}
														colorPalette={bookingFilter === filter.value ? "blue" : "gray"}
														onClick={() => setBookingFilter(filter.value)}>
														{filter.label}
													</Button>
												))}
											</HStack>
										</HStack>

										{bookingsError && (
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
													{bookingsError}
												</Text>
											</HStack>
										)}

										{overrideError && (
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
													{overrideError}
												</Text>
											</HStack>
										)}

										{!token ? (
											<Text fontSize="sm" color="text.secondary">
												Autentique-se como administrador para auditar reservas.
											</Text>
										) : loadingBookings ? (
											<Stack gap={3}>
												<Skeleton h="84px" borderRadius="xl" />
												<Skeleton h="84px" borderRadius="xl" />
											</Stack>
										) : adminBookings.length === 0 ? (
											<Box
												p={6}
												bg="surface.muted"
												border="1px dashed"
												borderColor="border.default"
												borderRadius="xl"
												textAlign="center">
												<Text fontSize="sm" color="text.secondary">
													Nenhuma reserva encontrada para o filtro selecionado.
												</Text>
											</Box>
										) : (
											<Stack gap={3}>
												{adminBookings.map((booking) => {
													const bookingStatus = booking.status as BookingStatus;
													const sortedSlots = [...(booking.slots ?? [])].sort(
														(a, b) =>
															new Date(a.slot.starts_at).getTime() -
															new Date(b.slot.starts_at).getTime(),
													);
													const dateSource =
														sortedSlots[0]?.slot.starts_at ?? booking.created_at;
													const isEditing = editingBookingId === booking.id;

													return (
														<Box
															key={booking.id}
															bg="surface.muted"
															border="1px solid"
															borderColor="border.subtle"
															borderRadius="xl"
															p={4}>
															<Stack gap={3}>
																<HStack
																	justify="space-between"
																	align="start"
																	flexWrap="wrap"
																	gap={3}>
																	<Stack gap={1.5}>
																		<HStack gap={2.5} flexWrap="wrap" align="center">
																			<Text fontWeight="700" fontSize="sm" color="text.primary">
																				{booking.student?.full_name || "Aluno"} →{" "}
																				{booking.instructor?.full_name || "Instrutor"}
																			</Text>
																			<BookingStatusBadge status={bookingStatus} />
																		</HStack>
																		<HStack
																			gap={3}
																			flexWrap="wrap"
																			fontSize="xs"
																			color="text.secondary">
																			<HStack gap={1}>
																				<Calendar size={13} aria-hidden="true" />
																				<Text>{formatDateLabel(dateSource)}</Text>
																			</HStack>
																			<HStack gap={1}>
																				<Clock size={13} aria-hidden="true" />
																				<Text>{formatTimeLabel(booking.slots)}</Text>
																			</HStack>
																			{booking.location_description && (
																				<Text>{booking.location_description}</Text>
																			)}
																		</HStack>
																	</Stack>

																	<HStack gap={2} flexWrap="wrap">
																		<Button asChild size="xs" variant="outline">
																			<RouterLink to={`/bookings/${booking.id}`}>
																				Detalhes
																			</RouterLink>
																		</Button>
																		<Button
																			size="xs"
																			variant="outline"
																			onClick={() => {
																				setEditingBookingId(isEditing ? null : booking.id);
																				setOverrideStatus(
																					bookingStatus === "REALIZADA"
																						? "CANCELADA"
																						: "REALIZADA",
																				);
																				setOverrideReason("");
																				setOverrideError(null);
																			}}>
																			Sobrescrever status
																		</Button>
																	</HStack>
																</HStack>

																{isEditing && (
																	<Box
																		bg="surface.panel"
																		border="1px solid"
																		borderColor="border.default"
																		borderRadius="lg"
																		p={3.5}>
																		<Stack gap={3}>
																			<Text
																				fontSize="xs"
																				fontWeight="700"
																				color="text.primary">
																				Sobrescrita auditada de status
																			</Text>
																			<HStack gap={3} flexWrap="wrap" align="center">
																				<Text
																					as="label"
																					fontSize="xs"
																					fontWeight="600"
																					color="text.secondary">
																					Novo status:
																					<chakra.select
																						aria-label="Novo status da reserva"
																						ml={2}
																						px={3}
																						py={1.5}
																						borderRadius="lg"
																						border="1px solid"
																						borderColor="border.default"
																						bg="surface.panel"
																						color="text.primary"
																						fontSize="xs"
																						value={overrideStatus}
																						onChange={(e) =>
																							setOverrideStatus(
																								e.target.value as BookingStatus,
																							)
																						}>
																						{OVERRIDE_STATUS_OPTIONS.map((opt) => (
																							<option key={opt.value} value={opt.value}>
																								{opt.label}
																							</option>
																						))}
																					</chakra.select>
																				</Text>
																			</HStack>
																			<Textarea
																				size="sm"
																				rows={2}
																				aria-label="Justificativa da sobrescrita"
																				placeholder="Informe a justificativa administrativa (mínimo 5 caracteres)..."
																				value={overrideReason}
																				onChange={(e) => setOverrideReason(e.target.value)}
																			/>
																			<HStack justify="flex-end" gap={2}>
																				<Button
																					size="xs"
																					variant="ghost"
																					onClick={() => setEditingBookingId(null)}>
																					Cancelar
																				</Button>
																				<Button
																					size="xs"
																					colorPalette="blue"
																					loading={savingOverride}
																					disabled={
																						overrideReason.trim().length < 5 ||
																						savingOverride
																					}
																					onClick={() => void handleOverrideSubmit(booking.id)}>
																					Aplicar sobrescrita
																				</Button>
																			</HStack>
																		</Stack>
																	</Box>
																)}
															</Stack>
														</Box>
													);
												})}
											</Stack>
										)}
									</Stack>
								</Box>
							</Stack>
						</Tabs.Content>
					</Stack>
				</Tabs.Root>
			</Stack>
		</Container>
	);
}
