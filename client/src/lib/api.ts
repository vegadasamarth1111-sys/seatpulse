export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'REQUEST_FAILED', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || '/api';
export { API_BASE };

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers: body === undefined ? { Accept: 'application/json' } : { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError(0, 'We could not reach the server. Check your connection and try again.', 'NETWORK_ERROR');
  }

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new CustomEvent('seatpulse:unauthorized'));
    }
    throw new ApiError(
      response.status,
      payload?.error?.message || 'Something went wrong. Please try again.',
      payload?.error?.code || 'REQUEST_FAILED',
      payload?.error?.details,
    );
  }

  return payload as T;
}

function query(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
}

export interface LoginPayload {
  email: string;
  password: string;
  remember?: boolean;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  acceptTerms: boolean;
}

export interface EventsQuery {
  q?: string;
  city?: string;
  category?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

export interface PaymentCard {
  number: string;
  name: string;
  expiry: string;
  cvc: string;
}

export interface AdminEventsQuery {
  q?: string;
  status?: string;
  page?: number;
  limit?: number;
  role?: string;
  eventId?: string;
}

export const api = {
  auth: {
    me: () => request<{ user: import('../types').User }>('/auth/me'),
    login: (payload: LoginPayload) => request<{ user: import('../types').User }>('/auth/login', { method: 'POST', body: payload }),
    register: (payload: RegisterPayload) =>
      request<{ user: import('../types').User }>('/auth/register', { method: 'POST', body: payload }),
    logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
    updateProfile: (payload: { name: string; avatarHue?: number }) =>
      request<{ user: import('../types').User }>('/auth/profile', { method: 'PATCH', body: payload }),
    changePassword: (payload: { currentPassword: string; newPassword: string }) =>
      request<{ ok: boolean; user: import('../types').User }>('/auth/change-password', { method: 'POST', body: payload }),
    forgotPassword: (email: string) =>
      request<{ ok: boolean; message: string; demoResetUrl?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { email },
      }),
    resetPassword: (token: string, password: string) =>
      request<{ ok: boolean; message: string }>('/auth/reset-password', { method: 'POST', body: { token, password } }),
  },
  events: {
    list: (params: EventsQuery = {}, signal?: AbortSignal) =>
      request<import('../types').EventsResponse>(`/events${query(params as Record<string, string | number | undefined>)}`, {
        signal,
      }),
    get: (slug: string, signal?: AbortSignal) =>
      request<import('../types').EventDetail>(`/events/${encodeURIComponent(slug)}`, { signal }),
    seats: (slug: string, section: string, signal?: AbortSignal) =>
      request<{ section: string; seats: import('../types').Seat[] }>(
        `/events/${encodeURIComponent(slug)}/seats${query({ section })}`,
        { signal },
      ),
  },
  holds: {
    create: (eventId: number, seatIds: number[]) =>
      request<{ hold: import('../types').Hold }>('/holds', { method: 'POST', body: { eventId, seatIds } }),
    get: (token: string) => request<{ hold: import('../types').Hold }>(`/holds/${encodeURIComponent(token)}`),
    upi: (token: string) =>
      request<{ payment: import('../types').UpiPayment }>(`/holds/${encodeURIComponent(token)}/upi`),
    active: () => request<{ hold: import('../types').Hold | null }>('/holds/active'),
    release: (token: string) =>
      request<{ released: boolean }>(`/holds/${encodeURIComponent(token)}`, { method: 'DELETE' }),
  },
  bookings: {
    pay: (holdToken: string, payment: { method: 'card'; card: PaymentCard } | { method: 'upi' }) =>
      request<{ booking: import('../types').Booking; alreadyPaid: boolean }>('/bookings', {
        method: 'POST',
        body: { holdToken, ...payment },
      }),
    mine: (status = '') =>
      request<{ bookings: import('../types').Booking[] }>(`/bookings${query({ status })}`),
    get: (reference: string) =>
      request<{ booking: import('../types').Booking }>(`/bookings/${encodeURIComponent(reference)}`),
    cancel: (reference: string) =>
      request<{ booking: import('../types').Booking }>(`/bookings/${encodeURIComponent(reference)}/cancel`, {
        method: 'POST',
      }),
  },
  admin: {
    stats: () => request<import('../types').Stats>('/admin/stats'),
    events: (params: AdminEventsQuery = {}) =>
      request<{ events: import('../types').EventSummary[]; pagination: import('../types').Pagination }>(
        `/admin/events${query(params as Record<string, string | number | undefined>)}`,
      ),
    event: (id: number) =>
      request<{ event: import('../types').EventSummary; sections: import('../types').SeatSection[] }>(`/admin/events/${id}`),
    createEvent: (payload: import('../types').EventInput) =>
      request<{ event: import('../types').EventSummary; sections: import('../types').SeatSection[] }>('/admin/events', {
        method: 'POST',
        body: payload,
      }),
    updateEvent: (id: number, payload: Partial<import('../types').EventInput>) =>
      request<{
        event: import('../types').EventSummary;
        sections: import('../types').SeatSection[];
        cancellation?: { releasedHolds: number; refundedBookings: number } | null;
      }>(`/admin/events/${id}`, { method: 'PATCH', body: payload }),
    deleteEvent: (id: number) =>
      request<{ deleted: boolean }>(`/admin/events/${id}`, { method: 'DELETE' }),
    bookings: (params: AdminEventsQuery = {}) =>
      request<{ bookings: import('../types').Booking[]; pagination: import('../types').Pagination }>(
        `/admin/bookings${query(params as Record<string, string | number | undefined>)}`,
      ),
    holds: () => request<{ holds: import('../types').AdminHold[] }>('/admin/holds'),
    users: (params: AdminEventsQuery = {}) =>
      request<{ users: import('../types').User[]; pagination: import('../types').Pagination }>(
        `/admin/users${query(params as Record<string, string | number | undefined>)}`,
      ),
    updateUser: (id: number, payload: { role?: string; isActive?: boolean }) =>
      request<{ user: import('../types').User }>(`/admin/users/${id}`, { method: 'PATCH', body: payload }),
  },
};
