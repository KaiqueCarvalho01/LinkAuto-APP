import { httpClient } from "./httpClient";
import { mapApiReviewToFrontend } from "./instructorService";
import type { ApiPublicReviewItem, ApiReviewResource } from "../types/api.types";
import type { BookingReview } from "../types/booking";

export const reviewService = {
  getBookingReviews: async (bookingId: string, token: string): Promise<BookingReview[]> => {
    const response = await httpClient.get<ApiReviewResource[]>(`/bookings/${bookingId}/reviews`, {
      token,
    });
    return (response.data || []).map(mapApiReviewToFrontend);
  },

  getInstructorReviews: async (slug: string, page = 1): Promise<ApiPublicReviewItem[]> => {
    const response = await httpClient.get<ApiPublicReviewItem[]>(
      `/instructors/${slug}/reviews?page=${page}&page_size=20`
    );
    return response.data || [];
  },

  submitReview: async (
    bookingId: string,
    rating: number,
    comment: string | null,
    token: string
  ): Promise<BookingReview> => {
    const response = await httpClient.post<ApiReviewResource>(
      `/bookings/${bookingId}/reviews`,
      { rating, comment },
      { token }
    );
    return mapApiReviewToFrontend(response.data);
  },
};
