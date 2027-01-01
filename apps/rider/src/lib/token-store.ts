import * as SecureStore from 'expo-secure-store';

/**
 * Tokens live in the device keystore (Android Keystore / iOS Keychain) through expo-secure-store,
 * never in AsyncStorage. A copy of the access token is kept in memory so each request does not
 * have to read the keystore.
 *
 * The background location task also reads them, possibly while the phone is locked, so they
 * are readable after the first unlock (iOS; Android has no such restriction).
 */
const ACCESS_KEY = 'rk_access_token';
const REFRESH_KEY = 'rk_refresh_token';
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

let accessToken: string | null = null;
let loaded = false;

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export async function loadTokens(): Promise<Partial<Tokens>> {
  const [access, refresh] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_KEY, OPTIONS),
    SecureStore.getItemAsync(REFRESH_KEY, OPTIONS),
  ]);
  accessToken = access;
  loaded = true;
  return { accessToken: access ?? undefined, refreshToken: refresh ?? undefined };
}

/**
 * Loads tokens from the keystore once per JS runtime. Needed when Android starts the app in the
 * background for the location task: no screen has run, so nothing is in memory yet.
 */
export async function ensureTokensLoaded(): Promise<void> {
  if (!loaded) await loadTokens();
}

export const getAccessToken = (): string | null => accessToken;

export const getRefreshToken = (): Promise<string | null> =>
  SecureStore.getItemAsync(REFRESH_KEY, OPTIONS);

export async function saveTokens(tokens: Tokens): Promise<void> {
  accessToken = tokens.accessToken;
  loaded = true;
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_KEY, tokens.accessToken, OPTIONS),
    SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken, OPTIONS),
  ]);
}

export async function clearTokens(): Promise<void> {
  accessToken = null;
  loaded = true;
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_KEY, OPTIONS),
    SecureStore.deleteItemAsync(REFRESH_KEY, OPTIONS),
  ]);
}
