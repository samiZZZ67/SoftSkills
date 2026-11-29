import { useCallback, useEffect, useState } from 'react';
import {
  api,
  ApiError,
  clearStoredAuthToken,
  getStoredAuthToken,
  setStoredAuthToken,
} from '../api/client';
import type { AuthStatusInfo } from '../types/course';

const AUTH_PROFILE_KEY = 'course-telegram-auth-profile';

function hasUnexpiredLocalToken(): { valid: boolean; username: string | null } {
  const token = getStoredAuthToken();
  if (!token) return { valid: false, username: null };
  const dot = token.indexOf('.');
  if (dot <= 0) return { valid: false, username: null };
  try {
    const b64 = token.slice(0, dot).replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const parsed = JSON.parse(atob(`${b64}${pad}`)) as { u?: string; exp?: number };
    if (!parsed.u || !parsed.exp || Date.now() > Number(parsed.exp)) {
      return { valid: false, username: null };
    }
    return { valid: true, username: parsed.u };
  } catch {
    try {
      const savedUser = window.localStorage.getItem(AUTH_PROFILE_KEY);
      return savedUser ? { valid: true, username: savedUser } : { valid: false, username: null };
    } catch {
      return { valid: false, username: null };
    }
  }
}

export function useAuth() {
  const [status, setStatus] = useState<AuthStatusInfo>(() => {
    const local = hasUnexpiredLocalToken();
    return {
      authRequired: true,
      authConfigured: local.valid,
      authenticated: local.valid,
      username: local.username,
      envControlled: false,
    };
  });
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const next = await api.getAuthStatus();
      setStatus(next);
      if (!next.authenticated) {
        if (next.authRequired && getStoredAuthToken()) {
          clearStoredAuthToken();
        }
        try {
          window.localStorage.removeItem(AUTH_PROFILE_KEY);
        } catch {
          // ignore
        }
      } else if (next.username) {
        try {
          window.localStorage.setItem(AUTH_PROFILE_KEY, next.username);
        } catch {
          // ignore
        }
      }
    } catch (err) {
      // Allow reading previously cached offline PWA content when offline with an unexpired token
      const isNetworkOffline =
        (err instanceof ApiError && err.status === 0) ||
        (typeof navigator !== 'undefined' && navigator.onLine === false);
      if (isNetworkOffline) {
        const local = hasUnexpiredLocalToken();
        if (local.valid) {
          setStatus({
            authRequired: true,
            authConfigured: true,
            authenticated: true,
            username: local.username,
            envControlled: false,
          });
          return;
        }
      }
    } finally {
      setIsCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    function onOnline() {
      void refreshAuth();
    }
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [refreshAuth]);

  useEffect(() => {
    function onUnauthorized() {
      clearStoredAuthToken();
      try {
        window.localStorage.removeItem(AUTH_PROFILE_KEY);
      } catch {
        // ignore
      }
      setStatus((prev) => ({
        ...prev,
        authRequired: true,
        authConfigured: true,
        authenticated: false,
        username: null,
      }));
    }
    window.addEventListener('ctg:auth-required', onUnauthorized);
    return () => window.removeEventListener('ctg:auth-required', onUnauthorized);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await api.login(username, password);
    setStoredAuthToken(res.token);
    try {
      window.localStorage.setItem(AUTH_PROFILE_KEY, res.username);
    } catch {
      // ignore
    }
    setStatus((prev) => ({
      ...prev,
      authRequired: true,
      authConfigured: true,
      authenticated: true,
      username: res.username,
    }));
    return res;
  }, []);

  const logout = useCallback(async () => {
    clearStoredAuthToken();
    try {
      window.localStorage.removeItem(AUTH_PROFILE_KEY);
      if (navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_API_CACHE' });
      }
    } catch {
      // ignore
    }
    try {
      await api.logout();
    } catch {
      // Ignore network logout error
    }
    await refreshAuth();
  }, [refreshAuth]);

  return {
    ...status,
    isCheckingAuth,
    isLocked: !status.authenticated,
    refreshAuth,
    login,
    logout,
  };
}
