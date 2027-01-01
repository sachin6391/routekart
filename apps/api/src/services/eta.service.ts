import type { TrackingEta, TrackingPoint } from '@routekart/shared';
import { distanceMeters } from '../lib/geo';

/**
 * ETA, kept simple on purpose and in its own file so a routing API can replace it later:
 * straight-line distance × 1.3 (roads are not straight) at 20 km/h (city traffic on a bike),
 * rounded to whole minutes, never under 2 minutes.
 */
export const ROAD_FACTOR = 1.3;
export const AVERAGE_SPEED_KMH = 20;
export const MIN_ETA_MINUTES = 2;

export function estimateEta(from: TrackingPoint, to: TrackingPoint): TrackingEta {
  const roadKm = (distanceMeters(from, to) / 1000) * ROAD_FACTOR;
  const minutes = Math.round((roadKm / AVERAGE_SPEED_KMH) * 60);
  return {
    distanceKm: Math.round(roadKm * 10) / 10,
    etaMinutes: Math.max(MIN_ETA_MINUTES, minutes),
  };
}
