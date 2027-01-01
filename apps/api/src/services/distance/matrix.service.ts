import { createHash } from 'node:crypto';
import { env } from '../../config/env';
import { getRedis } from '../../config/redis';
import type { LatLng } from '../../lib/geo';
import { logger } from '../../lib/logger';
import { HaversineProvider } from './haversine.provider';
import { OpenRouteServiceProvider } from './ors.provider';
import { DistanceProviderError, type DistanceMatrix, type DistanceProvider } from './types';

/**
 * The one entry point for distances: road distances from OpenRouteService when it has a key
 * and is answering, otherwise the straight-line estimate. Road results are cached in Redis
 * for 10 minutes, keyed by the rounded coordinates (4 decimals ≈ 11 m), so the same riders and
 * stops do not cost a new API call. Estimates are not cached: they are free to recompute.
 */

const CACHE_TTL_SECONDS = 10 * 60;
const PAUSE_KEY = 'distance:paused';

let primary: DistanceProvider | null = env.ORS_API_KEY
  ? new OpenRouteServiceProvider(env.ORS_API_KEY)
  : null;
const fallback = new HaversineProvider();

/** For tests: replace (or remove) the road-distance provider. */
export function setDistanceProvider(provider: DistanceProvider | null): void {
  primary = provider;
}

const round = (n: number): string => n.toFixed(4);

export function matrixCacheKey(providerName: string, points: LatLng[]): string {
  const coords = points.map((p) => `${round(p.lat)},${round(p.lng)}`).join(';');
  return `matrix:${providerName}:${createHash('sha1').update(coords).digest('hex')}`;
}

async function readCache(key: string): Promise<DistanceMatrix | null> {
  try {
    const cached = await getRedis().get(key);
    return cached ? (JSON.parse(cached) as DistanceMatrix) : null;
  } catch {
    return null;
  }
}

async function writeCache(key: string, matrix: DistanceMatrix): Promise<void> {
  try {
    await getRedis().set(key, JSON.stringify(matrix), 'EX', CACHE_TTL_SECONDS);
  } catch {
    // a cache miss next time is fine
  }
}

async function isPaused(): Promise<boolean> {
  try {
    return (await getRedis().exists(PAUSE_KEY)) === 1;
  } catch {
    return false;
  }
}

async function pause(seconds: number): Promise<void> {
  if (seconds <= 0) return;
  try {
    await getRedis().set(PAUSE_KEY, '1', 'EX', seconds);
  } catch {
    // without the pause the provider is simply tried again
  }
}

async function fromPrimary(provider: DistanceProvider, points: LatLng[]) {
  const key = matrixCacheKey(provider.name, points);
  const cached = await readCache(key);
  if (cached) return cached;
  if (await isPaused()) return null;
  try {
    const matrix = await provider.getMatrix(points);
    await writeCache(key, matrix);
    return matrix;
  } catch (err) {
    const pauseSeconds = err instanceof DistanceProviderError ? err.pauseSeconds : 0;
    logger.warn(
      `[distance] ${provider.name} failed, using the estimate: ${(err as Error).message}`,
    );
    await pause(pauseSeconds);
    return null;
  }
}

export async function getMatrix(points: LatLng[]): Promise<DistanceMatrix> {
  if (points.length === 0) return { distances: [], durations: [], source: fallback.name };
  if (points.length > 1 && primary) {
    const matrix = await fromPrimary(primary, points);
    if (matrix) return matrix;
  }
  return fallback.getMatrix(points);
}
