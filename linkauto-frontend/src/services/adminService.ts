import { httpClient } from "./httpClient";
import type { ApiBookingResource } from "../types/api.types";
import type { BookingStatus } from "../types/booking";
import type { DashboardRequest, UserAccount } from "../types/session";

// The API's maximum page size: admins see every pending request, not just the first 20
const PENDING_PAGE_SIZE = 100;

export interface PendingInstructors {
	readonly requests: DashboardRequest[];
	readonly total: number;
}

export interface AdminDocumentAsset {
	readonly url: string;
	readonly content_type: string;
}

export interface AdminInstructorDocumentBundle {
	readonly id: string;
	readonly uploaded_at: string;
	readonly review_status: string;
	readonly detran_credential: AdminDocumentAsset | null;
	readonly criminal_record: AdminDocumentAsset | null;
	readonly expires_in: number;
}

export interface AdminInstructorListPage {
	readonly items: UserAccount[];
	readonly total: number;
	readonly page: number;
	readonly pageSize: number;
}

export interface AdminBookingListPage {
	readonly items: ApiBookingResource[];
	readonly total: number;
	readonly page: number;
	readonly pageSize: number;
}

export type BookingJobName =
	| "booking-completion"
	| "booking-timeout"
	| "booking-reminder";

export interface BookingJobSummary {
	readonly processed: number;
	readonly booking_ids: string[];
	readonly failed: number;
	readonly failed_booking_ids: string[];
}

export interface PasswordResetLinkResult {
	readonly reset_url: string;
	readonly expires_at: string;
}

const toRequest = (account: UserAccount): DashboardRequest => {
	const profile = account.instructor_profile;
	const place = [profile?.city, profile?.state].filter(Boolean).join(" - ");
	return {
		id: account.id,
		name: profile?.full_name || account.email,
		city: place || "Sem cidade",
		date: "Pendente",
		time: "Revisão",
		specialties: profile?.specialties || [],
	};
};

export const adminService = {
	getPendingInstructors: async (token: string): Promise<PendingInstructors> => {
		const response = await httpClient.get<UserAccount[]>(
			`/admin/instructors?status=PENDENTE&page_size=${PENDING_PAGE_SIZE}`,
			{ token },
		);
		const accounts = response.data || [];
		const pagination = response.meta?.pagination as { total?: number } | undefined;
		return {
			requests: accounts.map(toRequest),
			total: pagination?.total ?? accounts.length,
		};
	},

	getInstructors: async (
		token: string,
		status?: string,
		page = 1,
		pageSize = 50,
	): Promise<AdminInstructorListPage> => {
		const params = new URLSearchParams({
			page: String(page),
			page_size: String(pageSize),
		});
		if (status) {
			params.set("status", status);
		}
		const response = await httpClient.get<UserAccount[]>(
			`/admin/instructors?${params.toString()}`,
			{ token },
		);
		const items = response.data || [];
		const pagination = response.meta?.pagination as
			| { total?: number; page?: number; page_size?: number }
			| undefined;
		return {
			items,
			total: pagination?.total ?? items.length,
			page: pagination?.page ?? page,
			pageSize: pagination?.page_size ?? pageSize,
		};
	},

	getInstructorDocuments: async (
		instructorId: string,
		token: string,
	): Promise<AdminInstructorDocumentBundle[]> => {
		const response = await httpClient.get<AdminInstructorDocumentBundle[]>(
			`/admin/instructors/${instructorId}/documents`,
			{ token },
		);
		return response.data || [];
	},

	approveInstructor: async (instructorId: string, token: string): Promise<void> => {
		await httpClient.patch(`/admin/instructors/${instructorId}/approve`, {}, { token });
	},

	// The reason is e-mailed to the instructor
	rejectInstructor: async (instructorId: string, reason: string, token: string): Promise<void> => {
		await httpClient.patch(`/admin/instructors/${instructorId}/reject`, { reason }, { token });
	},

	getAdminBookings: async (
		token: string,
		status?: BookingStatus,
		page = 1,
		pageSize = 20,
	): Promise<AdminBookingListPage> => {
		const params = new URLSearchParams({
			page: String(page),
			page_size: String(pageSize),
		});
		if (status) {
			params.set("status", status);
		}
		const response = await httpClient.get<ApiBookingResource[]>(
			`/admin/bookings?${params.toString()}`,
			{ token },
		);
		const items = response.data || [];
		const pagination = response.meta?.pagination as
			| { total?: number; page?: number; page_size?: number }
			| undefined;
		return {
			items,
			total: pagination?.total ?? items.length,
			page: pagination?.page ?? page,
			pageSize: pagination?.page_size ?? pageSize,
		};
	},

	overrideBookingStatus: async (
		bookingId: string,
		status: BookingStatus,
		reason: string,
		token: string,
	): Promise<ApiBookingResource> => {
		const response = await httpClient.patch<ApiBookingResource>(
			`/admin/bookings/${bookingId}/override`,
			{ status, reason },
			{ token },
		);
		return response.data;
	},

	runBookingJob: async (job: BookingJobName, token: string): Promise<BookingJobSummary> => {
		const response = await httpClient.post<BookingJobSummary>(`/jobs/${job}`, {}, { token });
		return response.data;
	},

	issuePasswordResetLink: async (
		userId: string,
		token: string,
	): Promise<PasswordResetLinkResult> => {
		const response = await httpClient.post<PasswordResetLinkResult>(
			`/admin/users/${userId}/password-reset-link`,
			{},
			{ token },
		);
		return response.data;
	},
};
