import type { Role } from '@routekart/shared';
import { createHash, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { ClientSession } from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env';
import { unauthorized } from '../lib/errors';
import { RefreshTokenModel } from '../models';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface TokenSubject {
  userId: string;
  businessId: string;
  role: Role;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
}

const refreshPayloadSchema = z.object({
  sub: z.string(),
  businessId: z.string(),
  jti: z.string(),
});
export type RefreshPayload = z.infer<typeof refreshPayloadSchema>;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function signAccessToken(subject: TokenSubject): string {
  return jwt.sign({ businessId: subject.businessId, role: subject.role }, env.JWT_ACCESS_SECRET, {
    subject: subject.userId,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
  });
}

async function issueRefreshToken(subject: TokenSubject, session?: ClientSession): Promise<string> {
  const token = jwt.sign(
    { businessId: subject.businessId, jti: randomUUID() },
    env.JWT_REFRESH_SECRET,
    { subject: subject.userId, expiresIn: REFRESH_TOKEN_TTL_SECONDS },
  );
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000);
  await RefreshTokenModel.create(
    [
      {
        userId: subject.userId,
        businessId: subject.businessId,
        tokenHash: hashToken(token),
        expiresAt,
      },
    ],
    { session },
  );
  return token;
}

export async function issueTokenPair(
  subject: TokenSubject,
  session?: ClientSession,
): Promise<TokenPair> {
  return {
    accessToken: signAccessToken(subject),
    refreshToken: await issueRefreshToken(subject, session),
    accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
  };
}

/** Checks the signature and expiry. Does not check revocation. */
export function verifyRefreshToken(
  token: string,
  options: { ignoreExpiration?: boolean } = {},
): RefreshPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, options);
    return refreshPayloadSchema.parse(decoded);
  } catch {
    throw unauthorized('Refresh token is invalid or expired');
  }
}
