import type { UploadSignature } from '@routekart/shared';
import { createHash } from 'node:crypto';
import { env } from '../config/env';
import { AppError, badRequest } from '../lib/errors';

/**
 * Signed, direct uploads to Cloudinary: the phone sends the photo straight to Cloudinary with a
 * signature made here, so the API secret never leaves the server and the API never handles the
 * file. Cloudinary rejects a signature older than 1 hour, and it is only valid for the folder
 * it names.
 */

interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

function cloudinaryConfig(): CloudinaryConfig {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new AppError(
      503,
      'UPLOADS_NOT_CONFIGURED',
      'Photo upload is not set up on the server. Ask the shop to use the OTP.',
    );
  }
  return {
    cloudName: CLOUDINARY_CLOUD_NAME,
    apiKey: CLOUDINARY_API_KEY,
    apiSecret: CLOUDINARY_API_SECRET,
  };
}

export const proofFolder = (businessId: string): string => `routekart/${businessId}/proofs`;

/**
 * Cloudinary's signature: the signed params sorted by name as `a=1&b=2`, then the API secret
 * appended, SHA-1, hex.
 */
export function signParams(params: Record<string, string | number>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1')
    .update(toSign + apiSecret)
    .digest('hex');
}

export function createProofUploadSignature(businessId: string, now = Date.now()): UploadSignature {
  const { cloudName, apiKey, apiSecret } = cloudinaryConfig();
  const folder = proofFolder(businessId);
  const timestamp = Math.floor(now / 1000);
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    apiKey,
    timestamp,
    folder,
    signature: signParams({ folder, timestamp }, apiSecret),
  };
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A photo URL is accepted only if it is an image in our Cloudinary cloud, in this business's
 * proof folder: https://res.cloudinary.com/<cloud>/image/upload/v<version>/routekart/<businessId>/proofs/<id>.<ext>
 */
export function isOwnProofPhoto(url: string, businessId: string): boolean {
  const { cloudName } = cloudinaryConfig();
  const pattern = new RegExp(
    `^https://res\\.cloudinary\\.com/${escapeRegExp(cloudName)}/image/upload/(?:v\\d+/)?` +
      `${escapeRegExp(proofFolder(businessId))}/[A-Za-z0-9_-]+\\.(?:jpe?g|png|webp|heic)$`,
  );
  return pattern.test(url);
}

export function assertOwnProofPhoto(url: string, businessId: string): void {
  if (!isOwnProofPhoto(url, businessId))
    throw badRequest('INVALID_PHOTO_URL', 'The photo must be uploaded through the RouteKart app.');
}
