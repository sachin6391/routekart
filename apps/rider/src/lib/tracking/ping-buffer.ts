import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LocationPing } from '@routekart/shared';

/**
 * Pings that could not be sent yet, kept on the phone (AsyncStorage) so they survive the app
 * being killed. Small on purpose: at most 200, the oldest are dropped first. (The full offline
 * outbox comes in Phase 5.)
 *
 * Every read-modify-write goes through one queue, because the background task and the screens
 * share this JS runtime and could otherwise overwrite each other's changes.
 */
const KEY = 'rk_ping_buffer';
export const MAX_BUFFERED_PINGS = 200;

let chain: Promise<unknown> = Promise.resolve();

function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

async function read(): Promise<LocationPing[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocationPing[]) : [];
  } catch {
    return [];
  }
}

const write = (pings: LocationPing[]): Promise<void> =>
  AsyncStorage.setItem(KEY, JSON.stringify(pings));

/** Adds pings at the end; drops the oldest beyond 200. Returns the new count. */
export function addPings(pings: LocationPing[]): Promise<number> {
  return serialized(async () => {
    const all = [...(await read()), ...pings].slice(-MAX_BUFFERED_PINGS);
    await write(all);
    return all.length;
  });
}

/** The oldest `max` pings, without removing them. */
export function peekPings(max: number): Promise<LocationPing[]> {
  return serialized(async () => (await read()).slice(0, max));
}

/** Removes the given pings (by recordedAt, which is unique per fix). Returns the new count. */
export function removePings(sent: LocationPing[]): Promise<number> {
  const done = new Set(sent.map((p) => p.recordedAt));
  return serialized(async () => {
    const left = (await read()).filter((p) => !done.has(p.recordedAt));
    await write(left);
    return left.length;
  });
}

export function countPings(): Promise<number> {
  return serialized(async () => (await read()).length);
}

export function clearPings(): Promise<void> {
  return serialized(() => AsyncStorage.removeItem(KEY));
}
