import { InvalidTransitionError } from '@routekart/shared';
import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { AppError, serviceUnavailable } from '../lib/errors';
import { logger } from '../lib/logger';

interface ErrorBody {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

const DUPLICATE_MESSAGES: Record<string, string> = {
  phone: 'This phone number is already registered',
  slug: 'This business slug is already taken',
};

function isDuplicateKeyError(
  err: unknown,
): err is { code: 11000; keyPattern?: Record<string, unknown> } {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

/** Redis went away while a command was running (ioredis has no common error class for these). */
function isRedisDownError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'MaxRetriesPerRequestError' ||
    err.message === 'Command timed out' ||
    err.message === 'Connection is closed.' ||
    err.message.startsWith("Stream isn't writeable")
  );
}

function toErrorBody(err: unknown): ErrorBody {
  if (isRedisDownError(err)) return toErrorBody(serviceUnavailable());
  if (err instanceof AppError) {
    return { status: err.status, code: err.code, message: err.message, details: err.details };
  }
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return { status: 400, code: 'VALIDATION_ERROR', message: 'Request is not valid', details };
  }
  if (err instanceof InvalidTransitionError) {
    return {
      status: 409,
      code: err.code,
      message: err.message,
      details: { from: err.from, to: err.to },
    };
  }
  if (isDuplicateKeyError(err)) {
    const field = Object.keys(err.keyPattern ?? {}).pop() ?? 'value';
    const message = DUPLICATE_MESSAGES[field] ?? `${field} already exists`;
    return { status: 409, code: 'DUPLICATE', message, details: { field } };
  }
  if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
    return { status: 400, code: 'VALIDATION_ERROR', message: err.message };
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return { status: 400, code: 'INVALID_JSON', message: 'Request body is not valid JSON' };
  }
  return { status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong' };
}

// Express needs all four arguments to treat this as an error handler.
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const body = toErrorBody(err);
  if (body.status >= 500) logger.error({ err, path: req.path }, 'unhandled error');
  const { status, ...error } = body;
  res.status(status).json({ error });
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` },
  });
}
