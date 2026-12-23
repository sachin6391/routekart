import { z } from 'zod';

/**
 * A latitude or longitude typed into a text box. Kept as a string in the form (so an empty
 * box is just "") and turned into a number when building the API payload.
 */
export function coordinateField(label: string, min: number, max: number, required: boolean) {
  return z
    .string()
    .trim()
    .refine((s) => !required || s !== '', `${label} is required`)
    .refine((s) => {
      if (s === '') return true;
      const n = Number(s);
      return Number.isFinite(n) && n >= min && n <= max;
    }, `${label} must be a number between ${min} and ${max}`);
}

/** Text box value -> optional number (empty box means "not given"). */
export const optionalNumber = (v: unknown): number | undefined =>
  v === '' || v === null || v === undefined ? undefined : Number(v);

/** Text box value -> optional string (blank means "not given"). */
export const optionalText = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v : undefined;

/** GeoJSON point from lat/lng text. Coordinates are [lng, lat]. */
export function toPoint(lat: string, lng: string) {
  return { type: 'Point' as const, coordinates: [Number(lng), Number(lat)] as [number, number] };
}
