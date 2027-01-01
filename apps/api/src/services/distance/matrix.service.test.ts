import { getRedis } from '../../config/redis';
import { getMatrix, matrixCacheKey, setDistanceProvider } from './matrix.service';
import { OpenRouteServiceProvider } from './ors.provider';
import { DistanceProviderError, type DistanceMatrix, type DistanceProvider } from './types';

const A = { lat: 28.6315, lng: 77.2167 }; // Connaught Place
const B = { lat: 28.6129, lng: 77.2295 }; // India Gate

const roadMatrix: DistanceMatrix = {
  distances: [
    [0, 3500],
    [3600, 0],
  ],
  durations: [
    [0, 600],
    [620, 0],
  ],
  source: 'ors',
};

function fakeProvider(impl: () => Promise<DistanceMatrix>): DistanceProvider & { calls: number } {
  const p = {
    name: 'ors' as const,
    calls: 0,
    getMatrix: async () => {
      p.calls += 1;
      return impl();
    },
  };
  return p;
}

afterEach(() => setDistanceProvider(null));

describe('getMatrix', () => {
  it('uses the straight-line estimate without a provider', async () => {
    const m = await getMatrix([A, B]);
    expect(m.source).toBe('estimate');
    const metres = m.distances[0]?.[1] ?? NaN;
    expect(metres).toBeCloseTo(3141, 0); // ~2.42 km straight × 1.3
    expect(m.durations[0]?.[1]).toBeCloseTo(metres / (20 / 3.6), 3);
    expect(m.distances[1]?.[1]).toBe(0);
  });

  it('uses the road provider and caches its answer for 10 minutes', async () => {
    const provider = fakeProvider(async () => roadMatrix);
    setDistanceProvider(provider);
    expect(await getMatrix([A, B])).toEqual(roadMatrix);
    // A few metres off still hits the same cache entry (4 decimals).
    expect(await getMatrix([{ lat: 28.63151, lng: 77.21671 }, B])).toEqual(roadMatrix);
    expect(provider.calls).toBe(1);
    const ttl = await getRedis().ttl(matrixCacheKey('ors', [A, B]));
    expect(ttl).toBeGreaterThan(590);
  });

  it('falls back to the estimate when the provider fails, and pauses it on a rate limit', async () => {
    const provider = fakeProvider(async () => {
      throw new DistanceProviderError('rate limit', 60);
    });
    setDistanceProvider(provider);
    expect((await getMatrix([A, B])).source).toBe('estimate');
    expect((await getMatrix([B, A])).source).toBe('estimate');
    expect(provider.calls).toBe(1); // paused after the 429
  });
});

describe('OpenRouteServiceProvider', () => {
  const respond = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    (async () => new Response(JSON.stringify(body), { status, headers })) as typeof fetch;

  it('sends [lng, lat] and reads distances and durations', async () => {
    let sent: { locations: number[][] } | undefined;
    const fetchFn = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(init.body as string);
      return new Response(JSON.stringify(roadMatrix), { status: 200 });
    }) as unknown as typeof fetch;
    const m = await new OpenRouteServiceProvider('key', fetchFn).getMatrix([A, B]);
    expect(sent?.locations).toEqual([
      [A.lng, A.lat],
      [B.lng, B.lat],
    ]);
    expect(m).toEqual(roadMatrix);
  });

  it('turns failures into DistanceProviderError', async () => {
    await expect(
      new OpenRouteServiceProvider('key', respond(429, {}, { 'retry-after': '30' })).getMatrix([
        A,
        B,
      ]),
    ).rejects.toMatchObject({ pauseSeconds: 30 });
    await expect(
      new OpenRouteServiceProvider('key', respond(500, {})).getMatrix([A, B]),
    ).rejects.toBeInstanceOf(DistanceProviderError);
    await expect(
      new OpenRouteServiceProvider(
        'key',
        respond(200, {
          distances: [
            [0, null],
            [1, 0],
          ],
          durations: [
            [0, 1],
            [1, 0],
          ],
        }),
      ).getMatrix([A, B]),
    ).rejects.toThrow('incomplete');
    const offline = (async () => {
      throw new Error('ECONNRESET');
    }) as unknown as typeof fetch;
    await expect(new OpenRouteServiceProvider('key', offline).getMatrix([A, B])).rejects.toThrow(
      'ECONNRESET',
    );
  });
});
