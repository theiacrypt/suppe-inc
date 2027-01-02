/**
 * Suppenstudios SSO & Playtime XP Client for Suppe Inc.
 * Achievements intentionally do NOT award XP yet.
 */

export interface SSOUser {
  id: string;
  username: string;
  role?: string;
  email?: string;
  avatar?: string;
}

export interface PlaytimeXpResult {
  success: boolean;
  awarded: boolean;
  xp: number;
}

const DEFAULT_AUTH_URL = 'https://auth.suppenstudios.work';
const DEFAULT_SIDEQUEST_URL = 'https://sidequest.suppenstudios.work';
const DEFAULT_STORAGE_KEY = 'suppenstudios_auth_token';
const DEFAULT_USER_CACHE_KEY = 'suppenstudios_auth_user';

export class SuppenstudiosSSO {
  private authUrl: string;
  private sidequestUrl: string;
  private appName: string;
  private tokenKey: string;

  constructor(
    config: {
      authPortalUrl?: string;
      sidequestUrl?: string;
      appName?: string;
      tokenStorageKey?: string;
    } = {}
  ) {
    this.authUrl = config.authPortalUrl || DEFAULT_AUTH_URL;
    this.sidequestUrl = config.sidequestUrl || DEFAULT_SIDEQUEST_URL;
    this.appName = config.appName || 'suppe-inc';
    this.tokenKey = config.tokenStorageKey || DEFAULT_STORAGE_KEY;
  }

  public redirectToLogin(options: { mode?: 'passkey' | 'password' | 'register'; returnTo?: string } = {}) {
    if (typeof window === 'undefined') return;

    const returnTo = options.returnTo || window.location.href;
    const url = new URL(this.authUrl);
    url.searchParams.set('return_to', returnTo);
    url.searchParams.set('app', this.appName);
    if (options.mode) url.searchParams.set('mode', options.mode);

    const existingToken = this.getToken();
    if (existingToken) url.searchParams.set('token', existingToken);

    window.location.href = url.toString();
  }

  public handleCallback(): string | null {
    if (typeof window === 'undefined') return null;

    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');

    if (token) {
      try {
        localStorage.setItem(this.tokenKey, token);
      } catch {
        // ignore storage errors
      }

      params.delete('token');
      params.delete('sso_auth');
      const newQuery = params.toString() ? `?${params.toString()}` : '';
      const newUrl = `${window.location.pathname}${newQuery}${window.location.hash}`;
      window.history.replaceState({}, document.title, newUrl);

      return token;
    }

    return this.getToken();
  }

  public getToken(): string | null {
    if (typeof window === 'undefined') return null;
    try {
      return localStorage.getItem(this.tokenKey);
    } catch {
      return null;
    }
  }

  public getSidequestUrl(): string {
    return this.sidequestUrl;
  }

  public async fetchCurrentUser(): Promise<SSOUser | null> {
    const token = this.getToken();
    if (!token) return null;

    try {
      const res = await fetch(`${this.authUrl}/api/auth/me`, {
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (res.ok) {
        const data = (await res.json()) as { user?: SSOUser };
        if (data && data.user && data.user.id) {
          try {
            localStorage.setItem(DEFAULT_USER_CACHE_KEY, JSON.stringify(data.user));
          } catch {
            // ignore storage errors
          }
          return data.user;
        }
      } else if (res.status === 401 || res.status === 403) {
        this.logout(false);
        return null;
      }
    } catch {
      // network error -> fall back to cache
    }

    try {
      const cached = localStorage.getItem(DEFAULT_USER_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as SSOUser;
        if (parsed && parsed.id) return parsed;
      }
    } catch {
      // ignore storage errors
    }

    return null;
  }

  public async awardPlaytimeXp(
    xp: number,
    reason: string,
    referenceId: string
  ): Promise<PlaytimeXpResult | null> {
    const token = this.getToken();
    if (!token) return null;

    try {
      const res = await fetch(`${this.sidequestUrl}/api/xp/playtime`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sourceApp: this.appName,
          xp,
          reason,
          referenceId,
        }),
      });

      if (res.ok) {
        return (await res.json()) as PlaytimeXpResult;
      }
    } catch (err) {
      console.warn('Could not award Suppenstudios playtime XP:', err);
    }

    return null;
  }

  public logout(redirect = false) {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(this.tokenKey);
      localStorage.removeItem(DEFAULT_USER_CACHE_KEY);
    } catch {
      // ignore storage errors
    }

    let domainPart = '';
    if (window.location.hostname.endsWith('suppenstudios.work')) {
      domainPart = '; domain=.suppenstudios.work';
    }
    document.cookie = `suppenstudios_session=; path=/; max-age=0; SameSite=Lax${domainPart}`;

    if (redirect) {
      window.location.reload();
    }
  }
}

export const ssoClient = new SuppenstudiosSSO();
