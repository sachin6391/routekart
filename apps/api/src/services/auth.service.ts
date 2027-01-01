import type { CreateBusinessInput, LoginInput } from '@routekart/shared';
import { compare, hash } from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import type { ClientSession } from 'mongoose';
import { env } from '../config/env';
import { unauthorized } from '../lib/errors';
import { runInTransaction } from '../lib/transaction';
import { BusinessModel, RefreshTokenModel, UserModel } from '../models';
import type { BusinessDocument } from '../models/business.model';
import type { UserDocument } from '../models/user.model';
import {
  hashToken,
  issueTokenPair,
  verifyRefreshToken,
  type TokenPair,
  type TokenSubject,
} from './token.service';

const BCRYPT_ROUNDS = env.NODE_ENV === 'test' ? 4 : 10;
// Compared against when the phone is unknown, so a wrong phone takes as long as a wrong password.
let dummyHash: Promise<string> | undefined;
const getDummyHash = (): Promise<string> =>
  (dummyHash ??= hash('not-a-real-password', BCRYPT_ROUNDS));

export interface AuthResult {
  user: UserDocument;
  tokens: TokenPair;
}

export interface RegisterResult extends AuthResult {
  business: BusinessDocument;
}

export function hashPassword(password: string): Promise<string> {
  return hash(password, BCRYPT_ROUNDS);
}

export function toTokenSubject(user: UserDocument): TokenSubject {
  return { userId: user.id as string, businessId: user.businessId.toString(), role: user.role };
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

/** Uses the slug the owner asked for, or makes one from the name (adding a suffix if taken). */
async function pickSlug(input: CreateBusinessInput['business']): Promise<string> {
  if (input.slug) return input.slug;
  const base = slugify(input.name) || 'shop';
  const taken = await BusinessModel.exists({ slug: base });
  return taken ? `${base}-${randomBytes(2).toString('hex')}` : base;
}

export async function registerBusiness(input: CreateBusinessInput): Promise<RegisterResult> {
  const slug = await pickSlug(input.business);
  const passwordHash = await hashPassword(input.owner.password);

  return runInTransaction(async (session: ClientSession) => {
    const [business] = await BusinessModel.create([{ ...input.business, slug }], { session });
    if (!business) throw new Error('Business was not created');
    const [user] = await UserModel.create(
      [
        {
          businessId: business._id,
          name: input.owner.name,
          phone: input.owner.phone,
          role: 'owner',
          passwordHash,
        },
      ],
      { session },
    );
    if (!user) throw new Error('Owner was not created');
    const tokens = await issueTokenPair(toTokenSubject(user), session);
    return { business, user, tokens };
  });
}

export async function login(input: LoginInput): Promise<AuthResult> {
  // The one lookup not scoped by businessId: the phone is what tells us the business.
  const user = await UserModel.findOne({ phone: input.phone }).select('+passwordHash');
  const ok = await compare(input.password, user?.passwordHash ?? (await getDummyHash()));
  if (!user || !ok) throw unauthorized('Invalid phone or password');
  const tokens = await issueTokenPair(toTokenSubject(user));
  return { user, tokens };
}

/** Swaps a refresh token for a new pair. The old token stops working (rotation). */
export async function refreshTokens(refreshToken: string): Promise<TokenPair> {
  const payload = verifyRefreshToken(refreshToken);
  const scope = { businessId: payload.businessId, userId: payload.sub };

  const revoked = await RefreshTokenModel.findOneAndUpdate(
    { ...scope, tokenHash: hashToken(refreshToken), revokedAt: null },
    { revokedAt: new Date() },
  );
  if (!revoked) {
    // Unknown, or used before: someone may have stolen it. Log this user out everywhere.
    await RefreshTokenModel.updateMany({ ...scope, revokedAt: null }, { revokedAt: new Date() });
    throw unauthorized('Refresh token has been revoked');
  }

  const user = await UserModel.findOne({ _id: payload.sub, businessId: payload.businessId });
  if (!user) throw unauthorized('User no longer exists');
  return issueTokenPair(toTokenSubject(user));
}

export interface CurrentUser {
  user: UserDocument;
  business: BusinessDocument;
}

export async function getCurrentUser(userId: string, businessId: string): Promise<CurrentUser> {
  const [user, business] = await Promise.all([
    UserModel.findOne({ _id: userId, businessId }),
    BusinessModel.findOne({ _id: businessId }),
  ]);
  if (!user || !business) throw unauthorized('User no longer exists');
  return { user, business };
}

export async function logout(refreshToken: string): Promise<void> {
  const payload = verifyRefreshToken(refreshToken, { ignoreExpiration: true });
  await RefreshTokenModel.updateOne(
    {
      businessId: payload.businessId,
      userId: payload.sub,
      tokenHash: hashToken(refreshToken),
      revokedAt: null,
    },
    { revokedAt: new Date() },
  );
}
