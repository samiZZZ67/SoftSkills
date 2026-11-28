import { useCallback, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'course-telegram-theme';

function getSystemTheme(): ThemeMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredTheme(): ThemeMode | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw === 'light' || raw === 'dark' ? raw : null;
  } catch {
    return null;
  }
}

export function useTheme() {
  const [explicitTheme, setExplicitTheme] = useState<ThemeMode | null>(() => readStoredTheme());
  const [systemTheme, setSystemTheme] = useState<ThemeMode>(() => getSystemTheme());

  const resolvedTheme: ThemeMode = explicitTheme ?? systemTheme;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (explicitTheme) {
      root.setAttribute('data-theme', explicitTheme);
    } else {
      root.removeAttribute('data-theme');
    }

    const themeColor = resolvedTheme === 'dark' ? '#13161B' : '#F5F6F8';
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.setAttribute('content', themeColor));
  }, [explicitTheme, resolvedTheme]);

  const toggleTheme = useCallback(() => {
    setExplicitTheme((prev) => {
      const current = prev ?? getSystemTheme();
      const next: ThemeMode = current === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors in restricted contexts
      }
      return next;
    });
  }, []);

  return {
    theme: resolvedTheme,
    hasExplicitPreference: explicitTheme !== null,
    toggleTheme,
  };
}
