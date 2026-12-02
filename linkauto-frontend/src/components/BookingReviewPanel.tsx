import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Award, CheckCircle2, Info, Star } from "lucide-react";
import { Box, Button, Heading, HStack, Skeleton, Stack, Text, Textarea } from "@chakra-ui/react";

import { ReviewStars } from "./ReviewStars";
import { apiErrorMessage } from "../services/apiErrorMessage";
import { reviewService } from "../services/reviewService";
import type { BookingReview, BookingStatus } from "../types/booking";

interface BookingReviewPanelProps {
	readonly bookingId: string;
	readonly bookingStatus: BookingStatus;
	readonly currentUserId: string;
	readonly counterpartName: string;
	readonly isStudent: boolean;
	readonly token: string | undefined;
	readonly onReviewSubmitted?: () => void;
}

const MAX_COMMENT_LENGTH = 1000;
const STAR_STEPS = [1, 2, 3, 4, 5] as const;

export function BookingReviewPanel({
	bookingId,
	bookingStatus,
	currentUserId,
	counterpartName,
	isStudent,
	token,
	onReviewSubmitted,
}: BookingReviewPanelProps) {
	const [reviews, setReviews] = useState<BookingReview[]>([]);
	const [loadedKey, setLoadedKey] = useState<string | null>(null);
	const [rating, setRating] = useState(0);
	const [comment, setComment] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	const isCompleted = bookingStatus === "REALIZADA";
	const requestKey = token && isCompleted ? `${bookingId}:${token}` : "";
	const loading = Boolean(requestKey) && loadedKey !== requestKey;

	useEffect(() => {
		if (!token || !isCompleted) {
			return;
		}
		let active = true;
		const key = `${bookingId}:${token}`;
		reviewService
			.getBookingReviews(bookingId, token)
			.then((data) => {
				if (active) {
					setReviews(data);
					setErrorMsg(null);
				}
			})
			.catch((err) => {
				console.error("Failed to load booking reviews:", err);
				if (active) {
					setErrorMsg("Não foi possível carregar as avaliações desta aula.");
				}
			})
			.finally(() => {
				if (active) setLoadedKey(key);
			});

		return () => {
			active = false;
		};
	}, [bookingId, isCompleted, token]);

	const myReview = reviews.find((review) => review.reviewerId === currentUserId);
	const receivedReview = reviews.find((review) => review.reviewerId !== currentUserId);

	const handleSubmit = async (event: FormEvent) => {
		event.preventDefault();
		if (!token || !isCompleted || rating < 1 || rating > 5) return;

		setSubmitting(true);
		setErrorMsg(null);
		try {
			const created = await reviewService.submitReview(
				bookingId,
				rating,
				comment.trim() ? comment.trim() : null,
				token,
			);
			setReviews((prev) => [...prev, created]);
			setComment("");
			onReviewSubmitted?.();
		} catch (err) {
			console.error("Failed to submit booking review:", err);
			setErrorMsg(
				apiErrorMessage(err, "Não foi possível enviar sua avaliação.", {
					CONFLICT: "Você já avaliou esta aula ou ela ainda não foi concluída.",
				}),
			);
		} finally {
			setSubmitting(false);
		}
	};

	const starLabel = (step: number) => (step === 1 ? "1 estrela" : `${step} estrelas`);

	return (
		<Box
			bg="surface.panel"
			border="1px solid"
			borderColor="border.default"
			borderRadius="2xl"
			p={{ base: 5, md: 6 }}>
			<Stack gap={4}>
				<Stack gap={1}>
					<HStack gap={2}>
						<Award size={18} aria-hidden="true" />
						<Heading size="md" color="text.primary">
							Avaliação mútua
						</Heading>
					</HStack>
					<Text fontSize="xs" color="text.muted">
						Registro bilateral de reputação entre aluno e instrutor após a conclusão da aula.
					</Text>
				</Stack>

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

				{!isCompleted ? (
					<HStack
						p={4}
						bg="surface.muted"
						border="1px solid"
						borderColor="border.subtle"
						borderRadius="xl"
						align="start"
						gap={3}
						color="text.secondary">
						<Box flexShrink={0} mt="2px">
							<Info size={16} aria-hidden="true" />
						</Box>
						<Text fontSize="sm" fontWeight="600">
							A avaliação mútua será liberada após a conclusão da aula (status Realizada).
						</Text>
					</HStack>
				) : loading ? (
					<Stack gap={3}>
						<Skeleton h="96px" borderRadius="xl" />
						<Skeleton h="80px" borderRadius="xl" />
					</Stack>
				) : (
					<Stack gap={4}>
						{myReview ? (
							<Box
								p={4}
								bg="state.success.bg"
								border="1px solid"
								borderColor="state.success.border"
								borderRadius="xl">
								<Stack gap={2}>
									<HStack justify="space-between" align="center" flexWrap="wrap" gap={2}>
										<HStack gap={1.5} color="state.success.fg">
											<CheckCircle2 size={15} aria-hidden="true" />
											<Text fontSize="xs" fontWeight="800" textTransform="uppercase">
												Sua avaliação enviada
											</Text>
										</HStack>
										<ReviewStars rating={myReview.rating} size={15} />
									</HStack>
									<Text fontSize="sm" color="text.primary" fontWeight="500">
										{myReview.comment || "Sem comentário escrito."}
									</Text>
								</Stack>
							</Box>
						) : (
							<Box
								as="form"
								onSubmit={(e) => void handleSubmit(e)}
								p={4}
								bg="surface.canvas"
								border="1px solid"
								borderColor="border.default"
								borderRadius="xl">
								<Stack gap={3}>
									<Text fontSize="sm" fontWeight="700" color="text.primary">
										{isStudent
											? `Avalie o instrutor ${counterpartName}`
											: `Avalie o aluno ${counterpartName}`}
									</Text>

									<HStack gap={1.5} role="radiogroup" aria-label="Nota de 1 a 5 estrelas">
										{STAR_STEPS.map((step) => {
											const active = step <= rating;
											return (
												<Button
													key={step}
													type="button"
													size="sm"
													minW="40px"
													h="40px"
													variant={active ? "subtle" : "outline"}
													borderColor={active ? "brand.solid" : "border.default"}
													aria-label={starLabel(step)}
													aria-pressed={rating === step}
													onClick={() => setRating(step)}
													p={0}>
													<Star
														size={18}
														fill={active ? "var(--chakra-colors-laStatus-pending)" : "none"}
														color={
															active
																? "var(--chakra-colors-laStatus-pending)"
																: "var(--chakra-colors-text-muted)"
														}
														aria-hidden="true"
													/>
												</Button>
											);
										})}
										<Text fontSize="xs" fontWeight="700" color="text.muted" ml={2}>
											{rating > 0 ? starLabel(rating) : "Selecione uma nota"}
										</Text>
									</HStack>

									<Stack gap={1.5}>
										<Text asChild fontSize="xs" fontWeight="700" color="text.secondary">
											<label htmlFor="booking-review-comment">Comentário (opcional)</label>
										</Text>
										<Textarea
											id="booking-review-comment"
											value={comment}
											onChange={(e) => setComment(e.target.value)}
											maxLength={MAX_COMMENT_LENGTH}
											rows={3}
											placeholder={
												isStudent
													? "Conte como foi a didática, pontualidade e clareza do instrutor..."
													: "Registre observações sobre pontualidade, atenção e evolução do aluno..."
											}
											bg="surface.panel"
											borderColor="border.default"
											borderRadius="xl"
										/>
									</Stack>

									<HStack justify="flex-end">
										<Button
											type="submit"
											size="sm"
											bg="brand.solid"
											color="text.inverse"
											_hover={{ bg: "brand.emphasized" }}
											loading={submitting}
											disabled={rating < 1 || !token || submitting}>
											Enviar avaliação
										</Button>
									</HStack>
								</Stack>
							</Box>
						)}

						{receivedReview ? (
							<Box
								p={4}
								bg="surface.muted"
								border="1px solid"
								borderColor="border.subtle"
								borderRadius="xl">
								<Stack gap={2}>
									<HStack justify="space-between" align="center" flexWrap="wrap" gap={2}>
										<Text fontSize="xs" fontWeight="800" color="text.muted" textTransform="uppercase">
											Avaliação recebida de {counterpartName}
										</Text>
										<ReviewStars rating={receivedReview.rating} size={15} />
									</HStack>
									<Text fontSize="sm" color="text.primary" fontWeight="500">
										{receivedReview.comment || "Sem comentário escrito."}
									</Text>
								</Stack>
							</Box>
						) : (
							<Box
								p={3.5}
								bg="surface.canvas"
								border="1px dashed"
								borderColor="border.default"
								borderRadius="xl">
								<Text fontSize="xs" fontWeight="600" color="text.muted">
									Aguardando avaliação de {counterpartName}.
								</Text>
							</Box>
						)}
					</Stack>
				)}
			</Stack>
		</Box>
	);
}
