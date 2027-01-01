import AsyncStorage from '@react-native-async-storage/async-storage';
import { INITIAL_ADAPTIVE, type AdaptiveState } from './adaptive';

/**
 * Duty and tracking state, shared by the background task and the screens.
 *
 * Saved in AsyncStorage because Android may restart the app in the background with only the
 * task running, and the task must still know the mode and the last sent fix. Screens subscribe
 * to changes (same JS runtime) through `subscribeTracking`.
 */
export interface TrackingState {
  onDuty: boolean;
  adaptive: AdaptiveState;
  /** ms of the last successful send. */
  lastSentAt: number | null;
  /** ms of the last GPS fix received. */
  lastFixAt: number | null;
  /** Pings waiting in the buffer. */
  pending: number;
  /** Short message about the last failed send, cleared on success. */
  lastError: string | null;
}

const KEY = 'rk_tracking_state';

export const INITIAL_TRACKING: TrackingState = {
  onDuty: false,
  adaptive: INITIAL_ADAPTIVE,
  lastSentAt: null,
  lastFixAt: null,
  pending: 0,
  lastError: null,
};

let state: TrackingState = INITIAL_TRACKING;
let loading: Promise<TrackingState> | null = null;
const listeners = new Set<() => void>();

/** Loads the saved state once per JS runtime. */
export function loadTracking(): Promise<TrackingState> {
  loading ??= (async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) state = { ...INITIAL_TRACKING, ...(JSON.parse(raw) as Partial<TrackingState>) };
    } catch {
      state = INITIAL_TRACKING;
    }
    listeners.forEach((l) => l());
    return state;
  })();
  return loading;
}

export const getTracking = (): TrackingState => state;

export async function updateTracking(patch: Partial<TrackingState>): Promise<TrackingState> {
  await loadTracking();
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  await AsyncStorage.setItem(KEY, JSON.stringify(state));
  return state;
}

export async function resetTracking(): Promise<void> {
  await loadTracking();
  state = INITIAL_TRACKING;
  listeners.forEach((l) => l());
  await AsyncStorage.removeItem(KEY);
}

export function subscribeTracking(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
