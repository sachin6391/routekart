import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env';

/** For login and register: 30 requests per IP per 15 minutes. Off in tests. */
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res) => {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in a few minutes.' },
    });
  },
});

/**
 * For the public tracking page: 60 requests per IP per minute (the page polls only as a
 * fallback when its socket is down). Off in tests.
 */
export const trackRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res) => {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again in a minute.' },
    });
  },
});

/**
 * For customer OTP login: 300 requests per IP per 15 minutes. All customers arrive through the
 * web server's IP, so this only stops floods; the limits per phone number are in
 * customer-auth.service.ts. Off in tests.
 */
export const customerLoginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  handler: (_req, res) => {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in a few minutes.' },
    });
  },
});
