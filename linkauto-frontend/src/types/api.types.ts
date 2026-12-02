export interface ApiStudentProfile {
  slug: string;
  full_name: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  license_type: string;
  avatar_url: string | null;
}

export interface ApiInstructorProfile {
  slug: string;
  full_name: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  bio: string | null;
  specialties: string[];
  price_per_hour: number | string | null;
  avatar_url: string | null;
  detran_status: string;
  action_radius_km: number;
  latitude: number | null;
  longitude: number | null;
  rating_avg: number;
  rating_count: number;
  is_active: boolean;
}

export interface ApiUserAccount {
  id: string;
  email: string;
  roles: string[];
  is_active: boolean;
  student_profile: ApiStudentProfile | null;
  instructor_profile: ApiInstructorProfile | null;
  created_at: string;
  updated_at: string;
}

export interface ApiInstructorSearchResult {
  id: string;
  slug: string;
  user_id?: string | undefined;
  full_name: string;
  city: string;
  state: string;
  specialties: string[];
  price_per_hour: number | null;
  rating_avg: number;
  rating_count: number;
  latitude: number;
  longitude: number;
  action_radius_km: number;
}

export interface ApiSlotResource {
  id: string;
  // Only on the instructor's own slots; the public slot list leaves it out
  instructor_id?: string;
  starts_at: string;
  ends_at: string;
  status: string;
}

export interface ApiBookingSlotResource {
  id: string;
  booking_id: string;
  slot_id: string;
  slot: ApiSlotResource;
}

export interface ApiBookingInstructorSummary {
  slug: string;
  full_name: string | null;
  avatar_url: string | null;
  city: string | null;
  state: string | null;
}

/** Public card returned by GET /users/public-instructors (`id` is the slug). */
export interface ApiPublicInstructor {
  id: string;
  slug: string;
  full_name: string | null;
  avatar_url: string | null;
  city: string | null;
  state: string | null;
  bio: string | null;
  specialties: string[];
  price_per_hour: number | null;
  rating_avg: number;
  rating_count: number;
  latitude: number | null;
  longitude: number | null;
  action_radius_km: number;
}

export interface ApiBookingResource {
  id: string;
  student_id: string;
  instructor_id: string;
  status: string;
  location_description: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  confirmed_at: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  slots: ApiBookingSlotResource[];
  instructor?: ApiBookingInstructorSummary | null | undefined;
  student?: ApiBookingStudentSummary | null | undefined;
}

export interface ApiBookingStudentSummary {
  slug?: string | null | undefined;
  full_name: string | null;
  avatar_url: string | null;
}

export interface ApiMessageResource {
  id: string;
  booking_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

export interface ApiReviewResource {
  id: string;
  booking_id: string;
  reviewer_id: string;
  reviewed_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiPublicReviewAuthor {
  id: string;
  slug: string;
  full_name: string;
  avatar_url?: string | null | undefined;
}

export interface ApiPublicReviewItem {
  id: string;
  reviewer: ApiPublicReviewAuthor;
  rating: number;
  comment?: string | null | undefined;
  created_at: string;
}

export interface ApiPublicInstructorProfile {
  id: string;
  slug: string;
  full_name: string;
  avatar_url?: string | null | undefined;
  city?: string | null | undefined;
  state?: string | null | undefined;
  bio?: string | null | undefined;
  specialties: string[];
  price_per_hour?: number | null | undefined;
  rating_avg: number;
  rating_count: number;
  detran_approved: boolean;
  reviews: ApiPublicReviewItem[];
}

export interface ApiPublicStudentProfile {
  id: string;
  slug: string;
  full_name: string;
  avatar_url?: string | null | undefined;
  city?: string | null | undefined;
  state?: string | null | undefined;
  license_type?: string | null | undefined;
  rating_avg: number;
  rating_count: number;
  completed_lessons_count: number;
  reviews: ApiPublicReviewItem[];
}
