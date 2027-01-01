import { distanceMeters, type LatLng } from '../../lib/geo';
import { AVERAGE_SPEED_KMH, ROAD_FACTOR } from '../eta.service';
import type { DistanceMatrix, DistanceProvider } from './types';

/** Straight line × 1.3 (roads are not straight) at 20 km/h (city traffic). Always works. */
export class HaversineProvider implements DistanceProvider {
  readonly name = 'estimate' as const;

  async getMatrix(points: LatLng[]): Promise<DistanceMatrix> {
    const distances = points.map((a) => points.map((b) => distanceMeters(a, b) * ROAD_FACTOR));
    const metresPerSecond = (AVERAGE_SPEED_KMH * 1000) / 3600;
    const durations = distances.map((row) => row.map((m) => m / metresPerSecond));
    return { distances, durations, source: this.name };
  }
}
