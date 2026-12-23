import { config } from '../config/env';
import { emailPass } from './ticket';
import { availability, expire, expireHolds, lockBooking } from './availability';
import { BookingStatus, PaymentStatus } from '@prisma/client';
import prisma from '../utils/db';
import { ApiError } from '../utils/ApiError';

const HOLD_DURATION_MINUTES = 5;

export interface HoldSeatsParams {
  showId: string;
  userId: string;
  seatIds: string[];
}

export interface SimulatePaymentParams {
  bookingId: string;
  userId: string;
  key?: string;
  paymentStatus: 'SUCCESS' | 'FAILED';
}

export class BookingService {

  static async holdSeats({ showId, userId, seatIds }: HoldSeatsParams) {
    if (seatIds.length < 1 || seatIds.length > 6) {
      throw new ApiError(400, 'You can hold between 1 and 6 seats', [], 'INVALID_SEAT_COUNT');
    }

    const sortedSeatIds = [...new Set(seatIds)].sort();
    if (sortedSeatIds.length !== seatIds.length) {
      throw new ApiError(400, 'Duplicate seat IDs provided', [], 'DUPLICATE_SEATS');
    }

    const show = await prisma.show.findUnique({
      where: { id: showId },
      include: { movie: true },
    });

    if (!show) {
      throw new ApiError(404, 'Show not found', [], 'SHOW_NOT_FOUND');
    }

    if (new Date() >= show.startTime) {
      throw new ApiError(400, 'Cannot book seats for a show that has already started', [], 'SHOW_ALREADY_STARTED');
    }

    await expireHolds(showId);
    return await prisma.$transaction(
      async (tx) => {
        const lockedShowSeats: Array<{
          id: string;
          showId: string;
          seatId: string;
          heldByUserId: string | null;
          heldUntil: Date | null;
          bookingId: string | null;
        }> = await tx.$queryRaw`
          SELECT "id", "showId", "seatId", "heldByUserId", "heldUntil", "bookingId"
          FROM "ShowSeat"
          WHERE "showId" = ${showId}
            AND "seatId" = ANY(${sortedSeatIds}::text[])
          ORDER BY "seatId" ASC
          FOR UPDATE
        `;

        if (lockedShowSeats.length !== sortedSeatIds.length) {
          throw new ApiError(404, 'One or more selected seats do not exist for this show', [], 'SEAT_NOT_FOUND');
        }

        const now = new Date();
        if (now >= show.startTime) throw new ApiError(400, 'Show has started', [], 'SHOW_ALREADY_STARTED');
        const holdExpiresAt = new Date(Math.min(show.startTime.getTime(), now.getTime() + HOLD_DURATION_MINUTES * 60000));
        for (const seat of lockedShowSeats) {
          const state = availability(seat, now);

          if (state === 'BOOKED') {
            throw new ApiError(409, 'One or more selected seats are already booked', [], 'SEAT_ALREADY_BOOKED');
          }

          if (state === 'HELD') {
            throw new ApiError(409, 'One or more selected seats are currently held by another user', [], 'SEAT_CURRENTLY_HELD');
          }
        }

        const totalAmount = show.price.times(sortedSeatIds.length);

        if (totalAmount.gt('99999999.99')) throw new ApiError(400, 'Booking amount exceeds the supported range', [], 'AMOUNT_OUT_OF_RANGE');
        const booking = await tx.booking.create({
          data: {
            userId,
            showId,
            totalAmount,
            status: BookingStatus.HELD,
            holdExpiresAt,
          },
        });

        const showSeatIds = lockedShowSeats.map((s) => s.id);
        await tx.showSeat.updateMany({
          where: { id: { in: showSeatIds } },
          data: {
            heldByUserId: userId,
            heldUntil: holdExpiresAt,
            heldBookingId: booking.id,
          },
        });

        const seats = await tx.seat.findMany({ where: { id: { in: sortedSeatIds } } });
        await tx.bookingSeat.createMany({ data: seats.map(seat => ({
          bookingId: booking.id, seatId: seat.id, label: seat.row + seat.number,
        })) });
        return {
          bookingId: booking.id,
          showId: show.id,
          movieTitle: show.movie.title,
          totalAmount: totalAmount.toFixed(2),
          seatCount: sortedSeatIds.length,
          holdExpiresAt,
          expiresInSeconds: Math.floor((holdExpiresAt.getTime() - now.getTime()) / 1000),
        };
      },
      {
        timeout: 10000,
      }
    );
  }

  static async simulatePayment({ bookingId, userId, paymentStatus, key }: SimulatePaymentParams) {
    if (key !== undefined && (!key.trim() || key.length > 200)) throw new ApiError(400, 'Invalid idempotency key');
    const payment = await prisma.$transaction(async tx => {
      await lockBooking(tx, bookingId);
      const booking = await tx.booking.findUnique({ where: { id: bookingId }, include: {
        show: { include: { movie: true } }, snapshots: true,
      } });
      if (!booking) throw new ApiError(404, 'Booking not found', [], 'BOOKING_NOT_FOUND');
      if (booking.userId !== userId) throw new ApiError(403, 'Forbidden', [], 'FORBIDDEN');
      if (key) {
        const attempt = await tx.paymentAttempt.findUnique({ where: { bookingId_key: { bookingId, key } } });
        if (attempt) {
          if (attempt.outcome !== paymentStatus) throw new ApiError(409, 'Key already used for another outcome');
          return { receipt: attempt.receipt, notify: false };
        }
      }
      const now = new Date();
      if (booking.status === 'EXPIRED') return null;
      if (booking.status !== 'HELD') throw new ApiError(409, 'Booking is no longer held', [], 'INVALID_BOOKING_STATUS');
      if (booking.holdExpiresAt <= now || booking.show.startTime <= now) {
        await expire(tx, bookingId);
        return null;
      }
      const payment = { status: PaymentStatus[paymentStatus], transactionRef: crypto.randomUUID() };
      await tx.payment.upsert({ where: { bookingId }, update: payment, create: {
        ...payment, bookingId, amount: booking.totalAmount,
      } });
      if (paymentStatus === 'SUCCESS') {
        const seats = await tx.showSeat.updateMany({
          where: { heldBookingId: bookingId }, data: { bookingId, heldBookingId: null, heldByUserId: null, heldUntil: null },
        });
        if (!seats.count || seats.count !== booking.snapshots.length) throw new ApiError(409, 'Seat ownership changed');
        await tx.booking.update({ where: { id: bookingId, status: 'HELD' }, data: { status: 'CONFIRMED' } });
      }
      const result = paymentStatus === 'SUCCESS' ? {
        bookingId, status: 'CONFIRMED', movieTitle: booking.show.movie.title,
        seats: booking.snapshots.map(s => s.label), totalAmount: booking.totalAmount.toFixed(2),
        startTime: booking.show.startTime.toISOString(), confirmedAt: now.toISOString(),
      } : { bookingId, status: 'PAYMENT_FAILED', message: 'Payment failed. Retry before the hold expires.',
        holdExpiresAt: booking.holdExpiresAt.toISOString(), remainingSeconds: Math.floor((booking.holdExpiresAt.getTime()-now.getTime())/1000) };
      if (key) await tx.paymentAttempt.create({ data: { bookingId, key, outcome: paymentStatus, receipt: JSON.parse(JSON.stringify(result)) } });
      return { receipt: result, notify: paymentStatus === 'SUCCESS' };
    });
    if (!payment) throw new ApiError(410, 'Seat hold expired', [], 'HOLD_EXPIRED');
    if (payment.notify && config.ticketEmailEnabled) {
      void emailPass(bookingId, userId).catch(() => console.warn('Ticket email failed', { bookingId }));
    }
    return payment.receipt;
  }

  static async releaseHold(bookingId: string, userId: string) {
    return await prisma.$transaction(async (tx) => {
      await lockBooking(tx, bookingId);
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
      });

      if (!booking) {
        throw new ApiError(404, 'Booking not found', [], 'BOOKING_NOT_FOUND');
      }

      if (booking.userId !== userId) {
        throw new ApiError(403, 'Forbidden: Access denied', [], 'FORBIDDEN');
      }

      if (booking.status !== BookingStatus.HELD) {
        throw new ApiError(409, 'Booking is no longer held', [], 'INVALID_BOOKING_STATUS');
      }

      await tx.booking.update({
        where: { id: bookingId, status: 'HELD' },
        data: { status: booking.holdExpiresAt <= new Date() ? 'EXPIRED' : 'RELEASED' },
      });

      await tx.showSeat.updateMany({
        where: { heldBookingId: bookingId },
        data: {
          heldBookingId: null,
          heldByUserId: null,
          heldUntil: null,
          bookingId: null,
        },
      });

      return { message: 'Hold successfully released' };
    });
  }

  static async cancelBooking(bookingId: string, userId: string) {
    return await prisma.$transaction(async (tx) => {
      await lockBooking(tx, bookingId);
      const now = new Date();
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: {
          show: true,
          payment: true,
        },
      });

      if (!booking) {
        throw new ApiError(404, 'Booking not found', [], 'BOOKING_NOT_FOUND');
      }

      if (booking.userId !== userId) {
        throw new ApiError(403, 'Forbidden: Access denied', [], 'FORBIDDEN');
      }

      if (booking.status !== BookingStatus.CONFIRMED) {
        throw new ApiError(400, 'Only confirmed bookings can be cancelled', [], 'INVALID_BOOKING_STATUS');
      }

      // Check if show is in the past
      if (booking.show.startTime <= now) {
        throw new ApiError(400, 'Cannot cancel a booking for a show that has already started or completed', [], 'SHOW_PAST');
      }

      // Enforce 2-hour cancellation rule
      const timeDifferenceMs = booking.show.startTime.getTime() - now.getTime();
      const twoHoursMs = 2 * 60 * 60 * 1000;
      if (timeDifferenceMs < twoHoursMs) {
        throw new ApiError(400, 'Bookings can only be cancelled up to 2 hours before showtime', [], 'CANCELLATION_DEADLINE_PASSED');
      }

      // Mark booking as CANCELLED
      const updatedBooking = await tx.booking.update({
        where: { id: bookingId, status: 'CONFIRMED' },
        data: { status: BookingStatus.CANCELLED },
      });

      if (booking.payment?.status === 'SUCCESS' && booking.payment.source === 'SIMULATED') {
        await tx.refund.create({ data: { paymentId: booking.payment.id, amount: booking.payment.amount } });
      }

      // Free seats immediately
      await tx.showSeat.updateMany({
        where: { bookingId },
        data: {
          heldByUserId: null,
          heldUntil: null,
          bookingId: null,
        },
      });

      return {
        bookingId: updatedBooking.id,
        status: 'CANCELLED',
        message: 'Booking successfully cancelled. Seats have been made available immediately.',
      };
    });
  }

  static async getUserBookings(userId: string) {
    const now = new Date();
    const bookings = await prisma.booking.findMany({
      where: { userId },
      include: {
        show: {
          include: {
            movie: true,
            screen: true,
          },
        },
        snapshots: true,
        payment: true,
      },
    });

    const upcoming = bookings.filter((b) => new Date(b.show.startTime) >= now);
    const past = bookings.filter((b) => new Date(b.show.startTime) < now);

    upcoming.sort((a, b) => new Date(a.show.startTime).getTime() - new Date(b.show.startTime).getTime());
    past.sort((a, b) => new Date(b.show.startTime).getTime() - new Date(a.show.startTime).getTime());

    const sorted = [...upcoming, ...past];

    return sorted.map((b) => ({
      id: b.id,
      movieTitle: b.show.movie.title,
      screenName: b.show.screen.name,
      startTime: b.show.startTime,
      totalAmount: b.totalAmount.toFixed(2),
      status: b.status,
      holdExpiresAt: b.holdExpiresAt,
      seats: b.snapshots.map(s => s.label),
      paymentStatus: b.payment?.status || 'NONE',
      createdAt: b.createdAt,
      canCancel:
        b.status === BookingStatus.CONFIRMED &&
        new Date(b.show.startTime).getTime() - now.getTime() >= 2 * 60 * 60 * 1000,
    }));
  }
}
