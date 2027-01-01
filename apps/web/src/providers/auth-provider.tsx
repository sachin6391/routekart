'use client';

import type { CreateBusinessInput, LoginInput } from '@routekart/shared';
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
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api-client';
import { networkError, toApiError } from '@/lib/api-error';
import { onSessionExpired, refreshAccessToken, setAccessToken } from '@/lib/session';
import type { Business, CurrentUser, User } from '@/lib/types';

type AuthState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'authenticated'; user: User; business: Business };

interface AuthContextValue {
  state: AuthState;
  login: (input: LoginInput) => Promise<void>;
  register: (input: CreateBusinessInput) => Promise<void>;
  logout: () => Promise<void>;
  /** After the shop's details or settings change. */
  updateBusiness: (business: Business) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Calls one of our /api/session routes, which keep the refresh token in a cookie. */
async function postSession<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/session/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw networkError();
  }
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

const fetchCurrentUser = () => apiFetch<CurrentUser>('/auth/me');

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const queryClient = useQueryClient();

  // On page load: try the refresh cookie. If it works, we are still logged in.
  // Not on customer pages (tracking and shop): this is the staff session.
  useEffect(() => {
    if (/^\/(track|shop)\//.test(window.location.pathname)) return;
    let cancelled = false;
    (async () => {
      const token = await refreshAccessToken();
      if (!token) {
        if (!cancelled) setState({ status: 'unauthenticated' });
        return;
      }
      try {
        const me = await fetchCurrentUser();
        if (!cancelled) setState({ status: 'authenticated', ...me });
      } catch {
        if (!cancelled) setState({ status: 'unauthenticated' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(
    () =>
      onSessionExpired(() => {
        setState((prev) => {
          if (prev.status === 'authenticated')
            toast.error('Your session has ended. Please log in again.');
          return { status: 'unauthenticated' };
        });
        queryClient.clear();
      }),
    [queryClient],
  );

  const login = useCallback(async (input: LoginInput) => {
    const { accessToken } = await postSession<{ accessToken: string }>('login', input);
    setAccessToken(accessToken);
    setState({ status: 'authenticated', ...(await fetchCurrentUser()) });
  }, []);

  const register = useCallback(async (input: CreateBusinessInput) => {
    const res = await postSession<{ accessToken: string } & CurrentUser>('register', input);
    setAccessToken(res.accessToken);
    setState({ status: 'authenticated', user: res.user, business: res.business });
  }, []);

  const logout = useCallback(async () => {
    await fetch('/api/session/logout', { method: 'POST' }).catch(() => undefined);
    setAccessToken(null);
    queryClient.clear();
    setState({ status: 'unauthenticated' });
  }, [queryClient]);

  const updateBusiness = useCallback((business: Business) => {
    setState((prev) => (prev.status === 'authenticated' ? { ...prev, business } : prev));
  }, []);

  const value = useMemo(
    () => ({ state, login, register, logout, updateBusiness }),
    [state, login, register, logout, updateBusiness],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** For pages inside the protected layout, where the user is always logged in. */
export function useCurrentUser(): CurrentUser {
  const { state } = useAuth();
  if (state.status !== 'authenticated') throw new Error('useCurrentUser needs a logged-in user');
  return { user: state.user, business: state.business };
}
