import { streamSeats } from '../services/seatEvents';
import { rateLimit } from 'express-rate-limit';
import { Router } from 'express';
import {
  listScreens,
  getShowById,
  getShowSeats,
  createShow,
  getShowOccupancy,
  deleteShow,
} from '../controllers/show.controller';
import { authenticate, requireAdmin } from '../middlewares/auth.middleware';
import { validateBody } from '../middlewares/validate.middleware';
import { createShowSchema } from '../validators';

const router = Router();

router.get('/screens', authenticate, requireAdmin, listScreens);
router.get('/:id', getShowById);
router.get('/:id/seat-events', rateLimit({ windowMs: 60000, limit: 60 }), streamSeats);
router.get('/:id/seats', (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authenticate(req, res, next);
  }
  next();
}, getShowSeats);

router.post('/', authenticate, requireAdmin, validateBody(createShowSchema), createShow);
router.delete('/:id', authenticate, requireAdmin, deleteShow);
router.get('/:id/occupancy', authenticate, requireAdmin, getShowOccupancy);

export default router;
