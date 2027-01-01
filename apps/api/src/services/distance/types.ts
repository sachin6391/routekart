import type { LatLng } from '../../lib/geo';

/** Travel between every pair of points: matrix[i][j] is from point i to point j. */
export interface DistanceMatrix {
  /** Metres. */
  distances: number[][];
  /** Seconds. */
  durations: number[][];
  /** Which provider made it: 'ors' (roads) or 'estimate' (straight line × 1.3). */
  source: 'ors' | 'estimate';
}

export interface DistanceProvider {
  readonly name: DistanceMatrix['source'];
  getMatrix(points: LatLng[]): Promise<DistanceMatrix>;
}

/** Thrown by a provider that cannot answer now (down, timed out, over its limit). */
export class DistanceProviderError extends Error {
  constructor(
    message: string,
    /** Seconds to stop asking this provider, e.g. after a 429. */
    readonly pauseSeconds = 0,
  ) {
    super(message);
    this.name = 'DistanceProviderError';
  }
}
