import type { ThemePreference } from '../types/game';

export type ResolvedTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'suppe_inc_theme';

const THEME_COLORS: Record<ResolvedTheme, string> = {
  dark: '#141210',
  light: '#F2ECE0',
};

export function normalizeThemePreference(value: unknown): ThemePreference {
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value;
  }
  return 'dark';
}

export function readStoredThemePreference(): ThemePreference {
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === 'light' || stored === 'dark' || stored === 'system') {
        return stored;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

export function applyThemeToDocument(pref: ThemePreference): ResolvedTheme {
  const normalized = normalizeThemePreference(pref);
  const resolved = resolveTheme(normalized);

  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, normalized);
    }
  } catch {
    // ignore storage errors
  }

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', THEME_COLORS[resolved]);
    }
  }

  return resolved;
}
