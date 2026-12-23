const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:4000";

const TOKEN_KEY = "adminToken";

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
  getEventTypes: () => request("/api/event-types"),
  createEventType: (body: any) =>
    request("/api/event-types", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateEventType: (id: number, body: any) =>
    request(`/api/event-types/${id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deleteEventType: (id: number) =>
    request(`/api/event-types/${id}`, { method: "DELETE" }),

  // Availability (multiple schedules + overrides)
  getAvailability: (scheduleId?: number) =>
    request(
      scheduleId
        ? `/api/availability?scheduleId=${scheduleId}`
        : "/api/availability"
    ),
  saveAvailability: (payload: any) =>
    request("/api/availability", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  createSchedule: (body: any) =>
    request("/api/availability/schedules", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteSchedule: (id: number) =>
    request(`/api/availability/schedules/${id}`, {
      method: "DELETE",
    }),

  // Bookings dashboard
  getBookings: () => request("/api/bookings"),
  cancelBooking: (id: number) =>
    request(`/api/bookings/${id}/cancel`, { method: "POST" }),

  // Public booking
  getEventTypePublic: (slug: string) =>
    request(`/api/public/event-types/${slug}`),
  getSlots: (slug: string, date: string, timezone: string) =>
    request(
      `/api/public/event-types/${slug}/slots?date=${date}&timezone=${encodeURIComponent(
        timezone
      )}`
    ),
  getAvailableDays: (slug: string, month: string, timezone: string) =>
    request<{ days: string[] }>(
      `/api/public/event-types/${slug}/available-days?month=${month}&timezone=${encodeURIComponent(
        timezone
      )}`
    ),
  getBooking: (uid: string) =>
    request(`/api/public/bookings/${encodeURIComponent(uid)}`),
  createBooking: (slug: string, body: any) =>
    request(`/api/public/event-types/${slug}/book`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};

