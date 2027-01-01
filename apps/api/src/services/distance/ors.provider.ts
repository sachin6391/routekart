import type { LatLng } from '../../lib/geo';
import { DistanceProviderError, type DistanceMatrix, type DistanceProvider } from './types';

const ORS_URL = 'https://api.openrouteservice.org/v2/matrix/driving-car';
const TIMEOUT_MS = 5_000;
/** The free plan allows 3,500 cells (e.g. 59 × 59) per request; we use far fewer. */
const MAX_POINTS = 50;

interface OrsResponse {
  distances?: (number | null)[][];
  durations?: (number | null)[][];
}

type Fetch = typeof fetch;

/**
 * OpenRouteService Matrix API: road distances and times between all points.
 * The "driving-car" profile is the closest ORS has to a scooter in city traffic.
 */
export class OpenRouteServiceProvider implements DistanceProvider {
  readonly name = 'ors' as const;

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: Fetch = fetch,
  ) {}

  async getMatrix(points: LatLng[]): Promise<DistanceMatrix> {
    if (points.length > MAX_POINTS) throw new DistanceProviderError('Too many points for ORS');
    const body = await this.request(points);
    const distances = body.distances;
    const durations = body.durations;
    // A null cell means ORS found no road between two points; let the caller fall back.
    if (!isFullMatrix(distances, points.length) || !isFullMatrix(durations, points.length))
      throw new DistanceProviderError('ORS returned an incomplete matrix');
    return { distances, durations, source: this.name };
  }

  private async request(points: LatLng[]): Promise<OrsResponse> {
    let res: Response;
    try {
      res = await this.fetchFn(ORS_URL, {
        method: 'POST',
        headers: { Authorization: this.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locations: points.map((p) => [p.lng, p.lat]), // ORS wants [lng, lat], like GeoJSON
          metrics: ['distance', 'duration'],
          units: 'm',
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new DistanceProviderError(`ORS request failed: ${(err as Error).message}`);
    }
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after'));
      throw new DistanceProviderError('ORS rate limit reached', retryAfter > 0 ? retryAfter : 60);
    }
    if (res.status === 401 || res.status === 403)
      throw new DistanceProviderError(`ORS refused the API key (${res.status})`, 10 * 60);
    if (!res.ok) throw new DistanceProviderError(`ORS answered ${res.status}`);
    try {
      return (await res.json()) as OrsResponse;
    } catch {
      throw new DistanceProviderError('ORS answered with invalid JSON');
    }
  }
}

function isFullMatrix(m: (number | null)[][] | undefined, n: number): m is number[][] {
  return (
    Array.isArray(m) &&
    m.length === n &&
    m.every(
      (row) => Array.isArray(row) && row.length === n && row.every((v) => typeof v === 'number'),
    )
  );
}
