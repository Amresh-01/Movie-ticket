import { z } from 'zod';
export const resetRequestSchema = z.object({ email: z.string().trim().email().transform(value => value.toLowerCase()) });
export const resetPasswordSchema = resetRequestSchema.extend({
  code: z.string().regex(/^\d{6}$/, 'Enter the six-digit code'),
  password: z.string().min(8, 'Use at least 8 characters').refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Use at most 72 UTF-8 bytes'),
});

export const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const createMovieSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  description: z.string().min(1, 'Description is required'),
  durationMin: z.number().int().positive('Duration must be a positive integer in minutes'),
  posterUrl: z.string().url('Invalid URL format').optional().or(z.literal('')),
});

export const updateMovieSchema = createMovieSchema.partial();

export const createShowSchema = z.object({
  movieId: z.string().uuid('Invalid movie ID'),
  screenId: z.string().uuid('Invalid screen ID'),
  startTime: z.string().datetime().optional(),
  wallTime: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).optional(),
  timeZone: z.string().min(1).optional(),
  price: z.union([z.string(), z.number()]).transform(String)
    .pipe(z.string().regex(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/, 'Use a price with up to two decimal places')
      .refine(value => /[1-9]/.test(value), 'Price must be positive')),
}).refine(v => v.startTime ? !v.wallTime && !v.timeZone : Boolean(v.wallTime && v.timeZone),
  'Supply either startTime in UTC or wallTime and timeZone');

export const holdSeatsSchema = z.object({
  seatIds: z
    .array(z.string().uuid('Each seatId must be a valid UUID'))
    .min(1, 'Must select at least 1 seat')
    .max(6, 'Cannot select more than 6 seats in a single booking'),
});

export const simulatePaymentSchema = z.object({
  status: z.enum(['SUCCESS', 'FAILED'], {
    errorMap: () => ({ message: "Status must be either 'SUCCESS' or 'FAILED'" }),
  }),
});
