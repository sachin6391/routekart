import { objectIdSchema, ROLES, type Role } from '@routekart/shared';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env';
import { unauthorized } from '../lib/errors';

export interface AuthContext {
  userId: string;
  businessId: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
      businessId?: string;
    }
  }
}

const accessPayloadSchema = z.object({
  sub: objectIdSchema,
  businessId: objectIdSchema,
  role: z.enum(ROLES),
});

export function readBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized('Missing Bearer token');
  return header.slice('Bearer '.length).trim();
}

export function verifyAccessToken(token: string): AuthContext {
  let decoded: unknown;
  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
  } catch {
    throw unauthorized('Access token is invalid or expired');
  }
  const parsed = accessPayloadSchema.safeParse(decoded);
  if (!parsed.success) throw unauthorized('Access token is invalid');
  const { sub, businessId, role } = parsed.data;
  return { userId: sub, businessId, role };
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const auth = verifyAccessToken(readBearerToken(req));
  req.auth = auth;
  req.businessId = auth.businessId;
  next();
}

/** For handlers behind `authenticate`: returns the caller, or throws 401. */
export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw unauthorized();
  return req.auth;
}
