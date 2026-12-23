export type Role = 'CUSTOMER' | 'ADMIN';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface ShowBrief {
  id: string;
  movieId: string;
  screenId: string;
  screen?: { name: string; timeZone: string; theatre?: { city: string; name: string } | null };
  startTime: string;
  endTime: string;
  price: string;
  availableSeatsCount?: number;
  totalSeats?: number;
}

export interface Movie {
  id: string;
  title: string;
  description: string;
  durationMin: number;
  language?: string;
  rating?: string;
  posterUrl?: string | null;
  isActive: boolean;
  genre?: string;
  genres?: string[];
  cast?: string[];
  director?: string;
  certification?: string;
  backdropUrl?: string | null;
  shows?: ShowBrief[];
}

export interface SeatInfo {
  showSeatId: string;
  seatId: string;
  row: string;
  number: number;
  status: 'AVAILABLE' | 'HELD' | 'HELD_BY_YOU' | 'BOOKED';
  holdExpiresInSeconds: number | null;
}

export interface ShowDetail {
  id: string;
  movieId: string;
  movieTitle: string;
  posterUrl?: string | null;
  startTime: string;
  endTime: string;
  price: string;
  screenName?: string;
  timeZone?: string;
}

export interface BookingReceipt {
  id: string;
  movieTitle: string;
  screenName: string;
  startTime: string;
  totalAmount: string;
  status: 'HELD' | 'RELEASED' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
  holdExpiresAt: string;
  seats: string[];
  paymentStatus: string;
  createdAt: string;
  posterUrl?: string;
}
