import { screenLabel } from '../utils/screenLabel';
import { demoPrefix } from '../services/demoShows';
import { Temporal } from '@js-temporal/polyfill';
import { randomUUID } from 'node:crypto';
import { availability, expireHolds } from '../services/availability';
import { Request, Response } from 'express';
import prisma from '../utils/db';
import { asyncHandler } from '../utils/asyncHandler';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';

// 15-minute cleaning and buffer period between shows
const CLEANING_BUFFER_MINUTES = 15;

export const getShowById = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const show = await prisma.show.findUnique({
    where: { id },
    include: {
      movie: true,
      screen: { include: { theatre: { select: { name: true, city: true } } } },
    },
  });

  if (!show) {
    throw new ApiError(404, 'Show not found', [], 'SHOW_NOT_FOUND');
  }

  res.json(new ApiResponse(200, { show: { ...show, price: show.price.toFixed(2) } }, 'Show details retrieved successfully'));
});

export const getShowSeats = asyncHandler<AuthenticatedRequest>(async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  await expireHolds(id);
  const currentUserId = req.user?.userId;
  const now = new Date();

  const show = await prisma.show.findUnique({
    where: { id },
    include: {
      movie: true,
      screen: { include: { theatre: { select: { name: true, city: true } } } },
      showSeats: {
        include: {
          seat: true,
          booking: {
            select: {
              id: true,
              status: true,
              userId: true,
            },
          },
        },
        orderBy: [
          { seat: { row: 'asc' } },
          { seat: { number: 'asc' } },
        ],
      },
    },
  });

  if (!show) {
    throw new ApiError(404, 'Show not found', [], 'SHOW_NOT_FOUND');
  }

  const seats = show.showSeats.map((item) => {
    let status: 'AVAILABLE' | 'HELD' | 'HELD_BY_YOU' | 'BOOKED' = 'AVAILABLE';
    let holdExpiresInSeconds: number | null = null;

    if (availability(item, now) === 'BOOKED') {
      status = 'BOOKED';
    } else if (item.heldUntil && availability(item, now) === 'HELD') {
      if (currentUserId && item.heldByUserId === currentUserId) {
        status = 'HELD_BY_YOU';
      } else {
        status = 'HELD';
      }
      holdExpiresInSeconds = Math.max(0, Math.floor((item.heldUntil.getTime() - now.getTime()) / 1000));
    }

    return {
      showSeatId: item.id,
      seatId: item.seatId,
      row: item.seat.row,
      number: item.seat.number,
      status,
      holdExpiresInSeconds,
    };
  });

  res.json(
    new ApiResponse(
      200,
      {
        show: {
          id: show.id,
          movieId: show.movieId,
          movieTitle: show.movie.title,
          screenName: screenLabel(show.screen),
          timeZone: show.screen.timeZone,
          posterUrl: show.movie.posterUrl,
          startTime: show.startTime,
          endTime: show.endTime,
          price: show.price.toFixed(2),
        },
        seats,
      },
      'Seats retrieved successfully'
    )
  );
});

export const listScreens = asyncHandler(async (_req: Request, res: Response) => {
  const screens = await prisma.screen.findMany({ where: { NOT: { name: { startsWith: demoPrefix } } }, select: { id: true, name: true, timeZone: true, theatre: {select: { name: true, city: true }} }, orderBy: { name: 'asc' } });
  res.json(new ApiResponse(200, { screens: screens.map(s => ({...s, name: screenLabel(s)})) }, 'Screens retrieved'));
});

export const createShow = asyncHandler(async (req: Request, res: Response) => {
  const { movieId, screenId, startTime, wallTime, timeZone, price } = req.body;

  const movie = await prisma.movie.findUnique({
    where: { id: movieId },
  });

  if (!movie || !movie.isActive) {
    throw new ApiError(404, 'Active movie not found', [], 'MOVIE_NOT_FOUND');
  }

  const screen = await prisma.screen.findUnique({
    where: { id: screenId },
    include: {
      seats: true,
    },
  });

  if (!screen || screen.name.startsWith(demoPrefix)) {
    throw new ApiError(404, 'Screen not found', [], 'SCREEN_NOT_FOUND');
  }

  let startDateTime: Date;
  if (wallTime) {
    if (timeZone !== screen.timeZone) throw new ApiError(400, 'Screen time zone mismatch', [], 'INVALID_TIME_ZONE');
    try {
      const local = Temporal.PlainDateTime.from(wallTime);
      startDateTime = new Date(local.toZonedDateTime(timeZone, { disambiguation: 'reject' }).epochMilliseconds);
    } catch {
      throw new ApiError(400, 'Invalid or ambiguous venue time', [], 'INVALID_VENUE_TIME');
    }
  } else {
    startDateTime = new Date(startTime);
  }
  if (startDateTime <= new Date()) throw new ApiError(400, 'Show must start in the future', [], 'SHOW_IN_PAST');
  const totalDurationMinutes = movie.durationMin + CLEANING_BUFFER_MINUTES;
  const endDateTime = new Date(startDateTime.getTime() + totalDurationMinutes * 60000);

  const createdShow = await prisma.$transaction(async (tx) => {
    const id = randomUUID();
    const inserted = await tx.$executeRaw`
      INSERT INTO "Show" (id, "movieId", "screenId", "startTime", "endTime", price, "updatedAt")
      VALUES (${id}, ${movieId}, ${screenId}, ${startDateTime}, ${endDateTime}, ${price}::numeric, CURRENT_TIMESTAMP)
      ON CONFLICT ON CONSTRAINT screen_schedule_exclusion DO NOTHING
    `;
    if (!inserted) throw new ApiError(409, 'Screen is occupied during this interval', [], 'SHOW_SCHEDULE_CONFLICT');
    const show = await tx.show.findUniqueOrThrow({ where: { id } });

    await tx.showSeat.createMany({
      data: screen.seats.map((seat) => ({
        showId: show.id,
        seatId: seat.id,
      })),
    });

    return show;
  });

  res.status(201).json(new ApiResponse(201, { show: { ...createdShow, price: createdShow.price.toFixed(2) } }, 'Show created successfully'));
});

export const getShowOccupancy = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const now = new Date();

  const show = await prisma.show.findUnique({
    where: { id },
    include: {
      movie: true,
      showSeats: {
        include: {
          booking: true,
        },
      },
    },
  });

  if (!show) {
    throw new ApiError(404, 'Show not found', [], 'SHOW_NOT_FOUND');
  }

  let bookedCount = 0;
  let heldCount = 0;
  let availableCount = 0;

  for (const seat of show.showSeats) {
    if (availability(seat, now) === 'BOOKED') {
      bookedCount++;
    } else if (availability(seat, now) === 'HELD') {
      heldCount++;
    } else {
      availableCount++;
    }
  }

  const totalSeats = show.showSeats.length || 80;
  const occupancyRate = totalSeats > 0 ? Number(((bookedCount / totalSeats) * 100).toFixed(1)) : 0;
  const ledger = await prisma.$queryRaw<Array<{ source: string; net: string }>>`
    SELECT p.source::text, SUM(p.amount - COALESCE(r.amount, 0))::numeric(30,2)::text AS net
    FROM "Payment" p JOIN "Booking" b ON b.id = p."bookingId"
    LEFT JOIN "Refund" r ON r."paymentId" = p.id
    WHERE b."showId" = ${id} AND p.status = 'SUCCESS'
    GROUP BY p.source
  `;
  const totalRevenue = ledger.find(row => row.source === 'PROVIDER')?.net ?? '0.00';
  const simulatedRevenue = ledger.find(row => row.source === 'SIMULATED')?.net ?? '0.00';

  // Retrieve bookings with customer details
  const confirmedBookings = await prisma.booking.findMany({
    where: {
      showId: id,
      status: 'CONFIRMED',
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      seats: {
        include: {
          seat: true,
        },
      },
    },
    orderBy: {
      createdAt: 'desc',
    },
  });

  const bookingsList = confirmedBookings.map((b) => ({
    id: b.id,
    customerName: b.user.name,
    customerEmail: b.user.email,
    seats: b.seats.map((s) => `${s.seat.row}${s.seat.number}`),
    totalAmount: b.totalAmount.toFixed(2),
    bookedAt: b.createdAt,
  }));

  res.json(
    new ApiResponse(
      200,
      {
        showId: show.id,
        movieTitle: show.movie.title,
        startTime: show.startTime,
        endTime: show.endTime,
        ticketPrice: show.price.toFixed(2),
        totalSeats,
        bookedCount,
        heldCount,
        availableCount,
        occupancyRate,
        totalRevenue,
        simulatedRevenue,
        bookings: bookingsList,
      },
      'Occupancy report generated successfully'
    )
  );
});

export const deleteShow = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;

  const show = await prisma.show.findUnique({
    where: { id },
    include: {
      bookings: {
        where: {
          status: 'CONFIRMED',
        },
      },
    },
  });

  if (!show) {
    throw new ApiError(404, 'Show not found', [], 'SHOW_NOT_FOUND');
  }

  if (show.bookings.length > 0) {
    throw new ApiError(
      400,
      'A show that already has confirmed bookings cannot be deleted',
      [],
      'SHOW_HAS_CONFIRMED_BOOKINGS'
    );
  }

  await prisma.show.delete({
    where: { id },
  });

  res.json(new ApiResponse(200, { message: 'Show deleted successfully' }, 'Show deleted successfully'));
});
