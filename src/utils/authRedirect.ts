const REDIRECT_STORAGE_KEY = 'og_auth_redirect_target';

const AUTH_ROUTES = new Set(['/login', '/signup', '/forgot-password', '/reset-password', '/auth/action', '/__/auth/action']);

/**
 * Validates that a redirect target is a strictly relative, safe internal application path.
 * Blocks protocol-relative URLs (//evil.com), backslashes, external origins, script schemes,
 * control characters, and auth route loops.
 */
export function isSafeInternalRedirect(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return false;
  // Must begin with single '/' (never '//' or '/\')
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return false;
  }
  // Reject control chars, backslashes, or embedded schemes
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return false;
  if (/(^|[^a-zA-Z0-9])(javascript|data|vbscript|file|blob):/i.test(trimmed)) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return false;

  const pathname = trimmed.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (AUTH_ROUTES.has(pathname.toLowerCase())) return false;

  // Reject admin routes as generic redirect target from unauthenticated flows
  if (pathname.toLowerCase() === '/admin' || pathname.toLowerCase().startsWith('/admin/')) {
    return false;
  }

  return true;
}

/**
 * Returns a sanitized internal redirect path or the provided fallback.
 */
export function sanitizeInternalRedirect(raw?: string | null, fallback = '/'): string {
  if (!isSafeInternalRedirect(raw)) return fallback;
  const trimmed = raw!.trim();
  // Strip any fragment to keep SPA route navigation clean
  return trimmed.split('#')[0] || fallback;
}

/**
 * Builds a /login or /signup URL carrying a validated internal redirect target.
 */
export function buildAuthRedirectPath(mode: 'login' | 'signup', targetPath?: string | null): string {
  const base = mode === 'signup' ? '/signup' : '/login';
  if (!isSafeInternalRedirect(targetPath)) return base;
  const safeTarget = sanitizeInternalRedirect(targetPath);
  return `${base}?redirect=${encodeURIComponent(safeTarget)}`;
}

/**
 * Stores a validated internal redirect destination in sessionStorage for resilience across refreshes / OAuth.
 */
export function savePendingAuthRedirect(targetPath: string): void {
  if (!isSafeInternalRedirect(targetPath)) return;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(REDIRECT_STORAGE_KEY, sanitizeInternalRedirect(targetPath));
    }
  } catch {
    // Ignore storage access errors
  }
}

export function peekPendingAuthRedirect(): string | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const stored = window.sessionStorage.getItem(REDIRECT_STORAGE_KEY);
      if (isSafeInternalRedirect(stored)) {
        return sanitizeInternalRedirect(stored);
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

export function consumePendingAuthRedirect(): string | null {
  const value = peekPendingAuthRedirect();
  clearPendingAuthRedirect();
  return value;
}

export function clearPendingAuthRedirect(): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(REDIRECT_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

/**
 * Reads a validated redirect target from a query string (falling back to sessionStorage).
 */
export function resolveAuthRedirectTarget(queryString?: string | null): string | null {
  try {
    const qs = queryString !== undefined ? queryString : (typeof window !== 'undefined' ? window.location.search : '');
    const params = new URLSearchParams(qs || '');
    const fromQuery = params.get('redirect');
    if (isSafeInternalRedirect(fromQuery)) {
      return sanitizeInternalRedirect(fromQuery);
    }
  } catch {
    // Ignore malformed query
  }
  return peekPendingAuthRedirect();
}

export function isSubmissionRedirectTarget(target?: string | null): boolean {
  if (!isSafeInternalRedirect(target)) return false;
  const p = target!.split('?')[0].toLowerCase();
  return p === '/submit-content' || p.startsWith('/submit-content/') || p === '/my-submissions' || p.startsWith('/my-submissions/');
}
