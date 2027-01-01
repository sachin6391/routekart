/**
 * Adaptive interval: pure functions (no Expo imports), so the rules are easy to read and test.
 *
 * - "moving": GPS every ~5 s. A fix is sent when the rider moved 10 m since the last sent one
 *   (or 30 s passed, so the dashboard still hears from a rider stuck in traffic).
 * - "still":  a cheaper, network-assisted fix every ~60 s.
 *
 * The location request itself uses no distance filter: with one, Android delivers nothing once
 * the rider stops, so we could never notice the stop and slow down. The 10 m rule is applied
 * here instead.
 */
export type TrackingMode = 'moving' | 'still';

export interface Fix {
  lat: number;
  lng: number;
  /** m/s from the GPS chip, or null when it gave none. */
  speed: number | null;
  /** metres */
  accuracy: number | null;
  /** degrees from north, or null */
  heading: number | null;
  /** ms */
  at: number;
}

export interface AdaptiveState {
  mode: TrackingMode;
  /** Consecutive slow fixes while moving. */
  slowCount: number;
  /** Last fix seen (sent or not). */
  lastFix: Fix | null;
  /** Last fix that was sent to the API. */
  lastSent: Fix | null;
}

export const INITIAL_ADAPTIVE: AdaptiveState = {
  mode: 'moving',
  slowCount: 0,
  lastFix: null,
  lastSent: null,
};

/** Below this (m/s, ~2.5 km/h) a fix counts as "slow". */
export const SLOW_SPEED = 0.7;
/** Above this (m/s, ~5.4 km/h) while still, the rider is moving again. */
export const MOVING_SPEED = 1.5;
/** This many slow fixes in a row (~20 s at 5 s) switch to "still". */
export const SLOW_FIXES_TO_STILL = 4;
/** Moving this far (m) from the last fix while still also means moving again. */
export const STILL_BREAKOUT_M = 50;
/** While moving, send a fix after this many metres... */
export const SEND_EVERY_M = 10;
/** ...or after this long (ms), whichever comes first. */
export const SEND_AT_LEAST_EVERY_MS = 30_000;
/** Fixes less accurate than this (m) are not trusted for the breakout check. */
const TRUSTED_ACCURACY_M = 50;

const toRad = (deg: number): number => (deg * Math.PI) / 180;

export function distanceM(a: Pick<Fix, 'lat' | 'lng'>, b: Pick<Fix, 'lat' | 'lng'>): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The chip's speed, or one worked out from the previous fix. */
export function speedOf(fix: Fix, previous: Fix | null): number | null {
  if (fix.speed !== null && fix.speed >= 0) return fix.speed;
  if (!previous || fix.at <= previous.at) return null;
  return distanceM(previous, fix) / ((fix.at - previous.at) / 1000);
}

function nextMode(
  state: AdaptiveState,
  fix: Fix,
  speed: number | null,
): Pick<AdaptiveState, 'mode' | 'slowCount'> {
  if (state.mode === 'moving') {
    const slow = speed !== null && speed < SLOW_SPEED;
    const slowCount = slow ? state.slowCount + 1 : 0;
    return slowCount >= SLOW_FIXES_TO_STILL
      ? { mode: 'still', slowCount: 0 }
      : { mode: 'moving', slowCount };
  }
  const fast = speed !== null && speed > MOVING_SPEED;
  const trusted = fix.accuracy === null || fix.accuracy <= TRUSTED_ACCURACY_M;
  const wandered =
    trusted && state.lastFix !== null && distanceM(state.lastFix, fix) > STILL_BREAKOUT_M;
  return fast || wandered ? { mode: 'moving', slowCount: 0 } : { mode: 'still', slowCount: 0 };
}

function shouldSend(mode: TrackingMode, fix: Fix, lastSent: Fix | null): boolean {
  if (!lastSent || mode === 'still') return true;
  return distanceM(lastSent, fix) >= SEND_EVERY_M || fix.at - lastSent.at >= SEND_AT_LEAST_EVERY_MS;
}

export interface Step {
  state: AdaptiveState;
  /** Fixes to send, in order. */
  send: Fix[];
  /** Set when the location request must be restarted with the other mode's options. */
  modeChanged: boolean;
}

/** Runs a batch of new fixes (oldest first) through the rules. */
export function step(initial: AdaptiveState, fixes: Fix[]): Step {
  let state = initial;
  const send: Fix[] = [];
  for (const fix of fixes) {
    const speed = speedOf(fix, state.lastFix);
    const { mode, slowCount } = nextMode(state, fix, speed);
    const withSpeed: Fix = { ...fix, speed };
    const sendIt = shouldSend(mode, withSpeed, state.lastSent);
    if (sendIt) send.push(withSpeed);
    state = { mode, slowCount, lastFix: withSpeed, lastSent: sendIt ? withSpeed : state.lastSent };
  }
  return { state, send, modeChanged: state.mode !== initial.mode };
}
