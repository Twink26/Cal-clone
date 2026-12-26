const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

const TOKEN_KEY = "adminToken";

// Shapes of what the API returns
export type LocationType = "video" | "phone" | "in_person";

// A question on an event type's booking form
export type Question = {
  id: string;
  label: string;
  type: "short" | "long";
  required: boolean;
};

// A guest's answer, saved with the question's wording at the time
export type Answer = { question: string; answer: string };

export type EventType = {
  id: number;
  title: string;
  description: string | null;
  duration: number;
  slug: string;
  beforeBuffer: number;
  afterBuffer: number;
  minimumNotice: number;
  hidden: boolean;
  locationType: LocationType | null;
  location: string | null;
  questions: Question[];
};

export type EventTypeInput = Partial<Omit<EventType, "id">>;

export type Rule = {
  id?: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

export type DateOverride = {
  id?: number;
  date: string; // ISO date from the server
  isBlocked: boolean;
  startTime: string | null;
  endTime: string | null;
};

export type ScheduleSummary = { id: number; name: string; isDefault: boolean };

export type Availability = {
  timezone: string;
  schedules: ScheduleSummary[];
  activeScheduleId: number;
  rules: Rule[];
  overrides: DateOverride[];
};

export type CreatedSchedule = {
  schedule: ScheduleSummary;
  rules: Rule[];
  overrides: DateOverride[];
};

export type BookingStatus = "CONFIRMED" | "CANCELLED";

export type BookingRow = {
  id: number;
  name: string;
  email: string;
  start: string;
  end: string;
  status: BookingStatus;
  cancelledBy: "host" | "guest" | null;
  cancelReason: string | null;
  rescheduledAt: string | null;
  answers: Answer[] | null;
  eventType: { title: string };
};

export type Bookings = {
  upcoming: BookingRow[];
  past: BookingRow[];
  canceled: BookingRow[];
};

export type PublicEventType = {
  title: string;
  description: string | null;
  duration: number;
  slug: string;
  hostName: string;
  locationType: LocationType | null;
  questions: Question[];
};

export type PublicProfile = {
  name: string;
  eventTypes: {
    title: string;
    description: string | null;
    duration: number;
    slug: string;
    locationType: LocationType | null;
  }[];
};

export type Slot = { start: string; end: string };

export type CreatedBooking = {
  id: number;
  uid: string;
  start: string;
  end: string;
};

export type BookingDetails = {
  uid: string;
  name: string;
  email: string;
  start: string;
  end: string;
  status: BookingStatus;
  cancelledBy: "host" | "guest" | null;
  cancelReason: string | null;
  rescheduledAt: string | null;
  title: string;
  slug: string;
  duration: number;
  hostName: string;
  locationType: LocationType | null;
  location: string | null;
  answers: Answer[];
};

let passwordRequired = false;

// The admin sign-in token, kept in this browser until it expires
export const auth = {
  // Whether the server has an admin password set (from /api/auth/check)
  isRequired: () => passwordRequired,
  setRequired: (value: boolean) => {
    passwordRequired = value;
  },
  getToken: () => localStorage.getItem(TOKEN_KEY),
  setToken: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  signOut: () => {
    localStorage.removeItem(TOKEN_KEY);
    window.dispatchEvent(new Event("admin-signed-out"));
  },
};

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = auth.getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  // An expired or wrong token on an admin page: go back to sign-in
  if (res.status === 401 && !path.startsWith("/api/auth/") && token) {
    auth.signOut();
  }
  if (!res.ok) {
    const text = await res.text();
    let message = text;
    try {
      message = JSON.parse(text).message || text;
    } catch {
      // not JSON, show the text as it is
    }
    const error = new Error(message || "Request failed") as Error & {
      status?: number;
    };
    error.status = res.status;
    throw error;
  }
  // 204 No Content has no body to parse
  if (res.status === 204) return undefined as T;
  return res.json();
}

// When rescheduling, the guest's own booking counts as free time
function rescheduleParam(uid?: string | null) {
  return uid ? `&reschedule=${encodeURIComponent(uid)}` : "";
}

export const api = {
  // Admin sign-in
  login: (password: string) =>
    request<{ token: string; expires: number }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),
  checkAuth: () => request<{ required: boolean }>("/api/auth/check"),

  getProfile: () =>
    request<{ name: string; email: string; timezone: string }>("/api/profile"),

  // Event types
  getEventTypes: () => request<EventType[]>("/api/event-types"),
  createEventType: (body: EventTypeInput) =>
    request<EventType>("/api/event-types", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateEventType: (id: number, body: EventTypeInput) =>
    request<EventType>(`/api/event-types/${id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deleteEventType: (id: number) =>
    request<void>(`/api/event-types/${id}`, { method: "DELETE" }),

  // Availability (multiple schedules + overrides)
  getAvailability: (scheduleId?: number) =>
    request<Availability>(
      scheduleId
        ? `/api/availability?scheduleId=${scheduleId}`
        : "/api/availability"
    ),
  saveAvailability: (payload: any) =>
    request("/api/availability", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createSchedule: (body: { name?: string; cloneFromId?: number; setDefault?: boolean }) =>
    request<CreatedSchedule>("/api/availability/schedules", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteSchedule: (id: number) =>
    request<void>(`/api/availability/schedules/${id}`, {
      method: "DELETE",
    }),

  // Bookings dashboard
  getBookings: () => request<Bookings>("/api/bookings"),
  cancelBooking: (id: number) =>
    request(`/api/bookings/${id}/cancel`, { method: "POST" }),

  // Public booking
  getEventTypePublic: (slug: string) =>
    request<PublicEventType>(`/api/public/event-types/${slug}`),
  getSlots: (slug: string, date: string, timezone: string, reschedule?: string | null) =>
    request<Slot[]>(
      `/api/public/event-types/${slug}/slots?date=${date}&timezone=${encodeURIComponent(timezone)}${rescheduleParam(reschedule)}`
    ),
  getAvailableDays: (slug: string, month: string, timezone: string, reschedule?: string | null) =>
    request<{ days: string[] }>(
      `/api/public/event-types/${slug}/available-days?month=${month}&timezone=${encodeURIComponent(timezone)}${rescheduleParam(reschedule)}`
    ),
  getBooking: (uid: string) =>
    request<BookingDetails>(`/api/public/bookings/${encodeURIComponent(uid)}`),
  rescheduleBooking: (uid: string, slot: { start: string; end: string }) =>
    request<BookingDetails>(`/api/public/bookings/${encodeURIComponent(uid)}/reschedule`, {
      method: "POST",
      body: JSON.stringify(slot),
    }),
  cancelBookingAsGuest: (uid: string, reason: string) =>
    request<BookingDetails>(`/api/public/bookings/${encodeURIComponent(uid)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  // A link the browser downloads directly, so no fetch here
  calendarFileUrl: (uid: string) =>
    `${API_BASE}/api/public/bookings/${encodeURIComponent(uid)}/calendar.ics`,
  getPublicProfile: () => request<PublicProfile>("/api/public/profile"),
  createBooking: (
    slug: string,
    body: { name: string; email: string; start: string; end: string; answers?: Record<string, string> }
  ) =>
    request<CreatedBooking>(`/api/public/event-types/${slug}/book`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};

