import { loginSchema } from '@routekart/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch, onSessionExpired } from '@/lib/api-client';
import { ApiError } from '@/lib/api-error';
import { clearTokens, getRefreshToken, loadTokens, saveTokens } from '@/lib/token-store';
import { stopDuty } from '@/lib/tracking/duty';
import type { Business, CurrentUser, LoginResponse, User } from '@/lib/types';

type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut'; notice?: string }
  | { status: 'signedIn'; user: User; business: Business };

interface AuthContextValue {
  state: AuthState;
  login: (phone: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const NOT_A_RIDER =
  'This app is only for riders. Owners and dispatchers, please use the RouteKart website.\nYe app sirf riders ke liye hai.';

const fetchMe = () => apiFetch<CurrentUser>('/auth/me');

/** Revokes the refresh token at the API. Best effort: logging out works offline too. */
async function revokeRefreshToken(refreshToken: string | null): Promise<void> {
  if (!refreshToken) return;
  await apiFetch('/auth/logout', { method: 'POST', body: { refreshToken }, anonymous: true }).catch(
    () => undefined,
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const queryClient = useQueryClient();

  // Auto-login: tokens from the keystore, checked against the API (refreshing them if needed).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { refreshToken } = await loadTokens();
      if (!refreshToken) {
        if (!cancelled) setState({ status: 'signedOut' });
        return;
      }
      try {
        const me = await fetchMe();
        if (cancelled) return;
        if (me.user.role !== 'rider') {
          await clearTokens();
          setState({ status: 'signedOut', notice: NOT_A_RIDER });
          return;
        }
        setState({ status: 'signedIn', ...me });
      } catch (err) {
        if (cancelled) return;
        // No internet at app start: the session may still be fine. Ask to log in only on a real 401.
        const sessionEnded = err instanceof ApiError && err.status === 401;
        if (sessionEnded) setState({ status: 'signedOut' });
        else
          setState({
            status: 'signedOut',
            notice: 'Could not reach the server. Check internet and log in again.',
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () =>
      onSessionExpired(() => {
        queryClient.clear();
        setState({
          status: 'signedOut',
          notice: 'Your session ended. Please log in again.\nDobara login karo.',
        });
      }),
    [queryClient],
  );

  const login = useCallback(async (phone: string, password: string) => {
    const input = loginSchema.parse({ phone, password });
    const res = await apiFetch<LoginResponse>('/auth/login', {
      method: 'POST',
      body: input,
      anonymous: true,
    });
    if (res.user.role !== 'rider') {
      await revokeRefreshToken(res.refreshToken);
      throw new ApiError(403, 'NOT_A_RIDER', NOT_A_RIDER);
    }
    await saveTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
    const me = await fetchMe();
    setState({ status: 'signedIn', ...me });
  }, []);

  const logout = useCallback(async () => {
    // GPS off, the API told, buffer cleared: before the tokens go.
    await stopDuty().catch(() => undefined);
    await revokeRefreshToken(await getRefreshToken());
    await clearTokens();
    queryClient.clear();
    setState({ status: 'signedOut' });
  }, [queryClient]);

  const value = useMemo(() => ({ state, login, logout }), [state, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** For screens behind the login guard, where a rider is always signed in. */
export function useCurrentUser(): CurrentUser {
  const { state } = useAuth();
  if (state.status !== 'signedIn') throw new Error('useCurrentUser needs a signed-in rider');
  return { user: state.user, business: state.business };
}
