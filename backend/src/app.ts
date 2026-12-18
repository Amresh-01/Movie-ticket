import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { config } from './config/env';
import authRoutes from './routes/auth.routes';
import movieRoutes from './routes/movie.routes';
import showRoutes from './routes/show.routes';
import bookingRoutes from './routes/booking.routes';
import type { AuthenticatedRequest } from './middlewares/auth.middleware';
import { ApiError } from './utils/ApiError';
import { ApiResponse } from './utils/ApiResponse';

export const createApp = () => {
  const app = express();

  app.set('trust proxy', config.trustProxyHops || false);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins }));
  const rateLimitOptions = {
    standardHeaders: 'draft-8' as const,
    legacyHeaders: false,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' },
    },
  };
  const limitAuth = rateLimit({ ...rateLimitOptions, windowMs: 15 * 60 * 1000, limit: 30 });
  const limitHolds = rateLimit({
    ...rateLimitOptions,
    windowMs: 60 * 1000,
    limit: 12,
    keyGenerator: (req: AuthenticatedRequest) => req.user!.userId,
  });
  app.use('/api/auth', limitAuth);
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Welcome root endpoint
  app.get('/', (req: Request, res: Response) => {
    res.json(
      new ApiResponse(
        200,
        {
          name: 'Cinema Ticket Booking API',
          version: '1.0.0',
          status: 'ONLINE',
          healthCheck: '/api/health',
          documentation: 'Available endpoints: /api/movies, /api/shows, /api/auth, /api/bookings',
        },
        'Welcome to Movie Ticket Booking Backend API'
      )
    );
  });

  // Health check endpoint
  app.get('/api/health', (req: Request, res: Response) => {
    res.json(
      new ApiResponse(
        200,
        {
          status: 'UP',
          timestamp: new Date().toISOString(),
        },
        'Health check passed'
      )
    );
  });

  // API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/movies', movieRoutes);
  app.use('/api/shows', showRoutes);
  app.use('/api', bookingRoutes(limitHolds));

  app.use((_req, res) => {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Endpoint not found' } });
  });

  // Centralized Error Handler
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
      const oversized = err.type === 'entity.too.large';
      res.status(oversized ? 413 : 400).json({
        success: false,
        error: oversized ? { code: 'BODY_TOO_LARGE', message: 'Request body too large' }
          : { code: 'INVALID_JSON', message: 'Invalid JSON request body' },
      });
      return;
    }
    if (err instanceof ApiError && (err.statusCode < 500 || err.code === 'RESET_UNAVAILABLE')) {
      res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message, details: err.errors },
      });
      return;
    }

    console.error('Unhandled Server Error:', err);
    res.status(500).json({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Internal Server Error' },
    });
  });

  return app;
};

export default createApp;
