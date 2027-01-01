import { LOGIN_OTP_LENGTH } from '@routekart/shared';
import bcrypt from 'bcryptjs';
import { randomBytes, randomInt } from 'node:crypto';

/** Lower than for passwords: an OTP lives for one delivery and is also rate limited by attempts. */
const OTP_BCRYPT_ROUNDS = 10;

/** 16 random bytes, base64url: 22 characters, not guessable. */
export function generateTrackingToken(): string {
  return randomBytes(16).toString('base64url');
}

/** A 4-digit OTP from a cryptographic random source, e.g. "0427". */
export function generateOtp(): string {
  return randomInt(0, 10_000).toString().padStart(4, '0');
}

/** For customer login: longer than the delivery OTP, because it opens an account. */
export function generateLoginOtp(): string {
  return randomInt(0, 10 ** LOGIN_OTP_LENGTH)
    .toString()
    .padStart(LOGIN_OTP_LENGTH, '0');
}

export function hashOtp(otp: string): Promise<string> {
  return bcrypt.hash(otp, OTP_BCRYPT_ROUNDS);
}

export function verifyOtp(otp: string, hash: string): Promise<boolean> {
  return bcrypt.compare(otp, hash);
}
