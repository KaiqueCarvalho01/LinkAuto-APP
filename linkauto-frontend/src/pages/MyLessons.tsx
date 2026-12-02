import { Calendar, CircleSlash2, Clock, MapPin, MessageSquare, Plus, AlertTriangle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Box,
  Button,
  Container,
  Heading,
  HStack,
  SimpleGrid,
  Stack,
  Text,
  Skeleton,
} from "@chakra-ui/react";

import { BookingStatusBadge } from "../components/BookingStatusBadge";
import { BookingStatusTimeline } from "../components/BookingStatusTimeline";
import { apiErrorMessage } from "../services/apiErrorMessage";
import { bookingService } from "../services/bookingService";
import type { BookingPreview, BookingStatus } from "../types/booking";

interface MyLessonsProps {
  readonly token: string | undefined;
  readonly onNewBooking: () => void;
}

type FilterValue = "TODAS" | BookingStatus;

const FILTER_OPTIONS: ReadonlyArray<{ readonly value: FilterValue; readonly label: string }> = [
  { value: "TODAS", label: "Todas" },
  { value: "CONFIRMADA", label: "Confirmadas" },
  { value: "PENDENTE", label: "Pendentes" },
  { value: "REALIZADA", label: "Realizadas" },
  { value: "CANCELADA", label: "Canceladas" },
];

const detailCtaLabel = (status: BookingStatus): string => {
  if (status === "CONFIRMADA") return "Abrir chat e detalhes";
  if (status === "REALIZADA") return "Avaliar e ver detalhes";
  return "Ver detalhes";
};

export default function MyLessons({ token, onNewBooking }: MyLessonsProps) {
  const [bookings, setBookings] = useState<BookingPreview[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const loading = reloading || (Boolean(token) && loadedFor !== token);
  const [statusFilter, setStatusFilter] = useState<FilterValue>("TODAS");
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    if (!token) return;
    setReloading(true);
    setErrorMessage(null);
    try {
      const data = await bookingService.getMyBookings(token, { as: "student" });
      setBookings(data);
    } catch (err) {
      console.error("Error loading bookings:", err);
      setErrorMessage("Não foi possível carregar seus agendamentos.");
    } finally {
      setReloading(false);
    }
  }, [token]);

  useEffect(() => {
    let isMounted = true;
    if (!token) return;
    bookingService
      .getMyBookings(token, { as: "student" })
      .then((data) => {
        if (isMounted) {
          setBookings(data);
          setErrorMessage(null);
        }
      })
      .catch((err) => {
        console.error("Error loading bookings:", err);
        if (isMounted) setErrorMessage("Não foi possível carregar seus agendamentos.");
      })
      .finally(() => {
        if (isMounted) setLoadedFor(token);
      });

    return () => {
      isMounted = false;
    };
  }, [token]);

  const handleCancel = async (bookingId: string) => {
    if (!token) return;

    setCancellingId(bookingId);
    setErrorMessage(null);
    try {
      await bookingService.cancelBooking(bookingId, token, "Cancelado pelo Aluno");
      setConfirmCancelId(null);
      await loadBookings();
    } catch (err: unknown) {
      console.error("Error cancelling booking:", err);
      setErrorMessage(
        apiErrorMessage(err, "Erro ao cancelar aula. Tente novamente.", {
          INVALID_TRANSITION: "Esta aula não pode mais ser cancelada. Atualize a página.",
        }),
      );
    } finally {
      setCancellingId(null);
    }
  };

  const countFor = (filter: FilterValue) =>
    filter === "TODAS" ? bookings.length : bookings.filter((b) => b.status === filter).length;

  const visibleBookings =
    statusFilter === "TODAS" ? bookings : bookings.filter((b) => b.status === statusFilter);

  return (
    <Stack minH="100vh" pb={12}>
      <Container maxW="6xl" pt={8}>
        <Stack gap={6}>
          <HStack
            justify="space-between"
            align={{ base: "start", md: "center" }}
            flexWrap="wrap"
            gap={3}>
            <Stack gap={1.5}>
              <Heading fontSize={{ base: "2xl", md: "3xl" }} color="text.primary">
                Meus agendamentos
              </Heading>
              <Text color="text.muted">
                Acompanhe a evolução das reservas, troque mensagens após confirmação e avalie suas aulas.
              </Text>
            </Stack>

            <Button
              onClick={onNewBooking}
              bg="brand.solid"
              color="text.inverse"
              _hover={{ bg: "brand.emphasized" }}>
              <Plus size={16} />
              Nova reserva
            </Button>
          </HStack>

          {!loading && bookings.length > 0 && (
            <HStack gap={2} flexWrap="wrap" role="group" aria-label="Filtrar por status">
              {FILTER_OPTIONS.map((option) => {
                const selected = statusFilter === option.value;
                return (
                  <Button
                    key={option.value}
                    size="sm"
                    variant={selected ? "solid" : "outline"}
                    bg={selected ? "brand.solid" : "surface.panel"}
                    color={selected ? "text.inverse" : "text.secondary"}
                    borderColor={selected ? "brand.solid" : "border.default"}
                    aria-pressed={selected}
                    onClick={() => setStatusFilter(option.value)}>
                    {option.label} ({countFor(option.value)})
                  </Button>
                );
              })}
            </HStack>
          )}

          {errorMessage && (
            <HStack
              p={4}
              bg="state.danger.bg"
              color="state.danger.fg"
              borderRadius="xl"
              border="1px solid"
              borderColor="state.danger.border"
              gap={2}
              role="alert">
              <AlertTriangle size={18} />
              <Text fontSize="sm" fontWeight="600">
                {errorMessage}
              </Text>
            </HStack>
          )}

          {loading ? (
            <SimpleGrid columns={{ base: 1, lg: 2 }} gap={4}>
              {["skeleton-1", "skeleton-2"].map((key) => (
                <Skeleton key={key} h="220px" borderRadius="2xl" />
              ))}
            </SimpleGrid>
          ) : (
            <SimpleGrid columns={{ base: 1, lg: 2 }} gap={4}>
              {visibleBookings.map((booking) => (
                <Box
                  key={booking.id}
                  bg="surface.panel"
                  border="1px solid"
                  borderColor="border.default"
                  borderRadius="2xl"
                  p={5}
                  boxShadow="sm">
                  <Stack gap={4}>
                    <HStack justify="space-between" align="start" gap={2}>
                      <Stack gap={1}>
                        <RouterLink
                          to={`/instructors/${booking.instructor.id}`}
                          className="no-underline">
                          <Text
                            fontWeight="700"
                            color="text.primary"
                            _hover={{ color: "brand.solid", textDecoration: "underline" }}>
                            {booking.instructor.fullName}
                          </Text>
                        </RouterLink>
                        <Text color="text.muted" fontSize="sm" fontWeight="500">
                          {[booking.instructor.city, booking.instructor.neighborhood]
                            .filter(Boolean)
                            .join(" - ")}
                        </Text>
                      </Stack>
                      <BookingStatusBadge status={booking.status} />
                    </HStack>

                    <Stack
                      bg="surface.muted"
                      border="1px solid"
                      borderColor="border.subtle"
                      borderRadius="xl"
                      px={3}
                      py={2.5}
                      gap={2}>
                      <HStack gap={4} flexWrap="wrap">
                        <HStack gap={1.5} color="text.secondary">
                          <Calendar size={14} aria-hidden="true" />
                          <Text fontSize="sm" fontWeight="600">
                            {booking.dateLabel}
                          </Text>
                        </HStack>
                        <HStack gap={1.5} color="text.secondary">
                          <Clock size={14} aria-hidden="true" />
                          <Text fontSize="sm" fontWeight="600">
                            {booking.timeLabel}
                          </Text>
                        </HStack>
                      </HStack>
                      {booking.locationDescription && (
                        <HStack gap={1.5} color="text.muted">
                          <MapPin size={14} aria-hidden="true" />
                          <Text fontSize="xs" fontWeight="500">
                            {booking.locationDescription}
                          </Text>
                        </HStack>
                      )}
                    </Stack>

                    {booking.cancellationReason && booking.status === "CANCELADA" && (
                      <Text fontSize="xs" color="state.danger.fg" fontWeight="600">
                        Motivo: {booking.cancellationReason}
                      </Text>
                    )}

                    <BookingStatusTimeline status={booking.status} />

                    <HStack
                      justify="space-between"
                      align="center"
                      pt={2}
                      borderTop="1px solid"
                      borderColor="border.subtle"
                      flexWrap="wrap"
                      gap={2}>
                      <Button
                        asChild
                        size="sm"
                        variant={booking.status === "CONFIRMADA" ? "solid" : "outline"}
                        bg={booking.status === "CONFIRMADA" ? "brand.solid" : undefined}
                        color={booking.status === "CONFIRMADA" ? "text.inverse" : "text.primary"}
                        borderColor={booking.status === "CONFIRMADA" ? undefined : "border.default"}
                        _hover={
                          booking.status === "CONFIRMADA"
                            ? { bg: "brand.emphasized" }
                            : { bg: "surface.muted" }
                        }>
                        <RouterLink to={`/bookings/${booking.id}`}>
                          <MessageSquare size={14} aria-hidden="true" />
                          {detailCtaLabel(booking.status)}
                        </RouterLink>
                      </Button>

                      {(booking.status === "PENDENTE" || booking.status === "CONFIRMADA") && (
                        <Box>
                          {confirmCancelId === booking.id ? (
                            <HStack gap={2} flexWrap="wrap">
                              <Text fontSize="xs" color="text.muted">
                                Tem certeza?
                              </Text>
                              <Button
                                size="sm"
                                colorPalette="red"
                                variant="solid"
                                loading={cancellingId === booking.id}
                                onClick={() => handleCancel(booking.id)}>
                                Sim, cancelar
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={cancellingId !== null}
                                onClick={() => setConfirmCancelId(null)}>
                                Não
                              </Button>
                            </HStack>
                          ) : (
                            <Button
                              size="sm"
                              colorPalette="red"
                              variant="ghost"
                              loading={cancellingId === booking.id}
                              disabled={cancellingId !== null}
                              onClick={() => setConfirmCancelId(booking.id)}>
                              Cancelar Aula
                            </Button>
                          )}
                        </Box>
                      )}
                    </HStack>
                  </Stack>
                </Box>
              ))}
            </SimpleGrid>
          )}

          {!loading && visibleBookings.length === 0 ? (
            <Box
              py={16}
              px={6}
              textAlign="center"
              bg="surface.panel"
              border="1px dashed"
              borderColor="border.default"
              borderRadius="2xl">
              <HStack justify="center" mb={2}>
                <CircleSlash2 size={18} color="currentColor" aria-hidden="true" />
              </HStack>
              <Text fontWeight="700" color="text.secondary">
                {bookings.length === 0
                  ? "Nenhum agendamento encontrado."
                  : "Nenhuma aula encontrada neste filtro."}
              </Text>
              <Text fontSize="sm" color="text.muted" mt={1} maxW="md" mx="auto">
                {bookings.length === 0
                  ? "Explore os instrutores credenciados e agende sua primeira aula prática."
                  : "Altere o filtro acima ou busque um novo instrutor."}
              </Text>
              {bookings.length === 0 ? (
                <Button
                  mt={4}
                  bg="brand.solid"
                  color="text.inverse"
                  _hover={{ bg: "brand.emphasized" }}
                  onClick={onNewBooking}>
                  <Plus size={16} />
                  Buscar Instrutores
                </Button>
              ) : (
                <Button
                  mt={4}
                  variant="outline"
                  onClick={() => setStatusFilter("TODAS")}>
                  Ver todas ({bookings.length})
                </Button>
              )}
            </Box>
          ) : null}
        </Stack>
      </Container>
    </Stack>
  );
}
