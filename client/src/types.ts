export type Role = 'user' | 'organizer' | 'admin';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  avatarHue: number;
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
  bookingCount?: number;
  totalSpendCents?: number;
}

export type SeatStatus = 'available' | 'held' | 'sold' | 'blocked';

export interface EventSummary {
  id: number;
  slug: string;
  title: string;
  artist: string;
  venue: string;
  city: string;
  category: string;
  description: string;
  startsAt: string;
  doorsAt: string | null;
  imageUrl: string | null;
  status: 'draft' | 'published' | 'cancelled';
  priceFromCents: number;
  totalSeats: number;
  availableSeats: number;
  heldSeats: number;
  soldSeats: number;
  createdAt: string;
  updatedAt: string;
  organizer?: { id: number; name: string } | null;
  revenueCents?: number;
}

export interface SeatSection {
  name: string;
  category: string;
  priceCents: number;
  rows: number;
  seatsPerRow: number;
  totalSeats: number;
  availableSeats: number;
  heldSeats: number;
  soldSeats: number;
  order: number;
}

export interface Seat {
  id: number;
  section: string;
  row: string;
  rowIndex: number;
  number: number;
  label: string;
  category: string;
  priceCents: number;
  status: SeatStatus;
}

export interface Pricing {
  subtotalCents: number;
  feeCents: number;
  totalCents: number;
  currency: string;
}

export interface EventBrief {
  id: number;
  slug: string;
  title: string;
  artist: string;
  venue: string;
  city: string;
  startsAt: string;
  doorsAt: string | null;
  imageUrl: string | null;
  status?: string;
  category?: string;
}

export interface Hold {
  token: string;
  status: 'active' | 'completed' | 'expired' | 'released';
  createdAt: string;
  expiresAt: string;
  secondsRemaining: number;
  serverNow: string;
  event: EventBrief;
  seats: Seat[];
  pricing: Pricing;
  holdTtlSeconds: number;
  expired?: boolean;
  booking?: { reference: string } | null;
}

export interface UpiPayment {
  gateway: string;
  upiId: string;
  payeeName: string;
  amountCents: number;
  currency: string;
  note: string;
  reference: string;
  deepLink: string;
  qrDataUrl: string;
  expiresAt: string;
}

export interface EventDetail {
  event: EventSummary;
  sections: SeatSection[];
  viewerHold: Hold | null;
}

export type BookingStatus = 'confirmed' | 'cancelled' | 'refunded';

export interface Booking {
  id: number;
  reference: string;
  status: BookingStatus;
  createdAt: string;
  cancelledAt: string | null;
  subtotalCents: number;
  feeCents: number;
  totalCents: number;
  currency: string;
  paymentBrand: string | null;
  cardLast4: string | null;
  seatCount: number;
  seatLabels: string[];
  seats: Seat[];
  event: EventBrief;
  canCancel: boolean;
  qrDataUrl?: string | null;
  checkInCode?: string;
  user?: { id: number; name: string; email: string };
}

export interface Pagination {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface EventsResponse {
  events: EventSummary[];
  pagination: Pagination;
  filters: { cities: string[]; categories: string[] };
}

export interface Stats {
  scope: Role;
  counts: {
    users: number;
    events: number;
    publishedEvents: number;
    bookings: number;
    ticketsSold: number;
    seatsHeld: number;
    activeHolds: number;
  };
  revenueCents: number;
  today: { bookings: number; revenueCents: number };
  series: Array<{ day: string; bookings: number; revenueCents: number }>;
  recentBookings: Array<{
    reference: string;
    totalCents: number;
    createdAt: string;
    status: BookingStatus;
    user: { name: string; email: string };
    event: { id: number; title: string; startsAt: string };
  }>;
  topEvents: Array<{
    id: number;
    slug: string;
    title: string;
    startsAt: string;
    soldSeats: number;
    totalSeats: number;
    revenueCents: number;
  }>;
  liveHolds: Array<{
    token: string;
    expiresAt: string;
    eventTitle: string;
    userName: string;
    seatCount: number;
  }>;
}

export interface AdminHold {
  token: string;
  eventTitle: string;
  eventSlug: string;
  user: { name: string; email: string };
  seatCount: number;
  subtotalCents: number;
  feeCents: number;
  expiresAt: string;
  createdAt: string;
}

export interface EventSectionInput {
  name: string;
  category: 'vip' | 'premium' | 'standard' | 'balcony';
  rows: number;
  seatsPerRow: number;
  priceCents: number;
}

export interface EventInput {
  title: string;
  artist: string;
  venue: string;
  city: string;
  category: string;
  description: string;
  startsAt: string;
  doorsAt: string | null;
  imageUrl: string | null;
  status: 'draft' | 'published' | 'cancelled';
  sections?: EventSectionInput[];
}
