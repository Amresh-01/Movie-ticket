import { issuePass, verifyPass } from '../services/ticket';
import { asyncHandler } from '../utils/asyncHandler';
import { requireAdmin, type AuthenticatedRequest } from '../middlewares/auth.middleware';
import { rateLimit } from 'express-rate-limit';
import { Router, type RequestHandler } from 'express';
import {
  holdSeats,
  simulatePayment,
  releaseHold,
  getMyBookings,
  cancelBooking,
} from '../controllers/booking.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { validateBody } from '../middlewares/validate.middleware';
import { holdSeatsSchema, simulatePaymentSchema } from '../validators';

export default function createBookingRoutes(limitHolds: RequestHandler) {
  const router = Router();
  router.post('/shows/:id/hold', authenticate, limitHolds, validateBody(holdSeatsSchema), holdSeats);
  router.post('/bookings/:id/simulate-payment', authenticate, validateBody(simulatePaymentSchema), simulatePayment);
  router.post('/bookings/:id/pay', authenticate, validateBody(simulatePaymentSchema), simulatePayment);
  router.post('/bookings/:id/release', authenticate, releaseHold);
  router.post('/bookings/:id/cancel', authenticate, cancelBooking);

  const limitTickets = rateLimit({ windowMs: 60000, limit: 60 });
  router.get('/bookings/:id/ticket', authenticate, limitTickets, asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const { code, png, pdf } = await issuePass(req.params.id, req.user!.userId);
    res.set('Cache-Control', 'no-store').json({ success: true, data: {
      code, png: png.toString('base64'), pdf: pdf.toString('base64'),
    } });
  }));
  router.post('/tickets/verify', authenticate, requireAdmin, limitTickets, asyncHandler(async (req, res) => {
    const data = await verifyPass(req.body?.code);
    res.set('Cache-Control', 'no-store').json({ success: true, data });
  }));

  // Customer bookings list (only own bookings)
  router.get('/bookings/my', authenticate, getMyBookings);

  return router;
}
