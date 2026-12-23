import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler';
import db from '../utils/db';
import { ApiError } from '../utils/ApiError';
import { ApiResponse } from '../utils/ApiResponse';
import { demoPrefix } from '../services/demoShows';

const label = z.string().trim().min(1).max(80).transform(value => value.replace(/\s+/g, ' '));
export const screenSchema = z.object({
  name: label, city: label,
  screen: label.refine(name => !name.startsWith(demoPrefix)),
  timeZone: z.string().trim().refine(zone => {
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; }
    catch { return false; }
  }),
  rows: z.number().int().min(1).max(12),
  columns: z.number().int().min(2).max(16),
});

export const createScreen = asyncHandler(async (req, res) => {
  const { name, city, screen, timeZone, rows, columns } = req.body as z.infer<typeof screenSchema>;
  const key = JSON.stringify([city, name]).normalize('NFC').toLowerCase();
  try {
    const created = await db.$transaction(async tx => {
      const theatre = await tx.theatre.upsert({
        where: { key }, create: { name, city, key, timeZone }, update: { key },
      });
      if (theatre.timeZone !== timeZone) throw new ApiError(409, 'Use the existing theatre time zone: ' + theatre.timeZone);
      const duplicate = await tx.screen.findFirst({
        where: { theatreId: theatre.id, name: {equals:screen, mode:'insensitive'} },
      });
      if (duplicate) throw new ApiError(409, 'That screen already exists at this theatre.');
      return tx.screen.create({ data: {
        theatreId: theatre.id, name: screen, timeZone,
        seats: { createMany: { data: Array.from({length:rows*columns}, (_,i) => ({
          row: String.fromCharCode(65 + Math.floor(i / columns)), number: i % columns + 1,
        })) } },
      } });
    });
    res.status(201).json(new ApiResponse(201, {screen:created}, 'Screen created'));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ApiError(409, 'Screen conflict. Refresh and try again.');
    }
    throw error;
  }
});
