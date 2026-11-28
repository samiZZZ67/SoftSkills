import { useCallback, useEffect, useState } from 'react';
import { api, clearStoredAuthToken, getStoredAuthToken, setStoredAuthToken } from '../api/client';
import type { AuthStatusInfo } from '../types/course';

export function useAuth() {
  const [status, setStatus] = useState<AuthStatusInfo>({
    authRequired: false,
    authConfigured: false,
    authenticated: false,
    username: null,
    envControlled: false,
  });
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const next = await api.getAuthStatus();
      setStatus(next);
      if (!next.authenticated && next.authRequired && getStoredAuthToken()) {
        clearStoredAuthToken();
      }
    } catch {
      // Keep non-blocking state if backend is unreachable
    } finally {
      setIsCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    function onUnauthorized() {
      clearStoredAuthToken();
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
      await api.logout();
    } catch {
      // Ignore network logout error
    }
    await refreshAuth();
  }, [refreshAuth]);

  return {
    ...status,
    isCheckingAuth,
    isLocked: status.authRequired && !status.authenticated,
    refreshAuth,
    login,
    logout,
  };
}
