import { AlertSubscription, AlertSubscriberMetrics } from '../types/database';
import { auth, db, isFirebaseConfigured } from './firebase';
import { FirebaseAuthService } from './firebase/authService';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  where,
  limit as firestoreLimit
} from 'firebase/firestore';
import { AuditService } from './auditService';
import * as XLSX from 'xlsx';

export interface SubscribeParams {
  email: string;
  categories?: string[];
  regions?: string[];
  frequency?: 'instant' | 'daily' | 'weekly';
  source?: string;
  userId?: string;
  consentGiven?: boolean;
  mode?: 'subscribe' | 'preferences_only';
  reactivate?: boolean;
}

export interface SubscribeResult {
  success: boolean;
  subscriber: AlertSubscription;
  alreadySubscribed?: boolean;
  alreadyVerified?: boolean;
  verificationRequired?: boolean;
  emailSent?: boolean;
  deliveryStatus?: 'accepted' | 'failed' | 'unconfigured';
  emailProvider?: string;
  retryAfterSeconds?: number;
  canRetry?: boolean;
  reactivated?: boolean;
  isNew?: boolean;
  preferencesOnly?: boolean;
  message: string;
}

export interface TokenPreferencesSnapshot {
  maskedEmail: string;
  categories: string[];
  regions: string[];
  frequency: 'instant' | 'daily' | 'weekly';
  status: 'pending_verification' | 'active' | 'unsubscribed';
  active: boolean;
  consentGiven: boolean;
  consentTimestamp?: string | null;
  unsubscribedAt?: string | null;
  updatedAt?: string;
}

export interface AdminSubscribersResult {
  success: boolean;
  subscribers: AlertSubscription[];
  total: number;
  page: number;
  totalPages: number;
  firestoreSynced?: boolean;
  metrics: AlertSubscriberMetrics;
}

const LOCAL_STORAGE_KEY = 'opp_gh_local_alert_subscriptions';
const DEFAULT_CATEGORIES = ['Scholarships', 'Jobs', 'Internships', 'Grants', 'Training'];

function normalizeEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

function createTimeoutSignal(ms = 15000): { signal?: AbortSignal; cleanup: () => void } {
  if (typeof AbortController !== 'undefined') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    return { signal: controller.signal, cleanup: () => clearTimeout(timer) };
  }
  return { signal: undefined, cleanup: () => {} };
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 15000): Promise<Response> {
  const { signal, cleanup } = createTimeoutSignal(timeoutMs);
  try {
    return await fetch(input, { ...init, signal: init.signal || signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Request timed out while contacting the server. Please check your connection and try again.');
    }
    throw err;
  } finally {
    cleanup();
  }
}

async function getOptionalAuthToken(
  tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>,
  forceRefresh = false
): Promise<string | null> {
  if (tokenGetter) {
    try {
      const tok = await tokenGetter(forceRefresh);
      if (tok) return tok;
    } catch {}
  }
  try {
    if (auth?.currentUser) {
      return await auth.currentUser.getIdToken(forceRefresh);
    }
  } catch {}
  return null;
}

async function buildCanonicalDocId(email: string): Promise<string> {
  const normalized = normalizeEmail(email);
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const data = new TextEncoder().encode(normalized);
      const digest = await crypto.subtle.digest('SHA-256', data);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `sub_${hex.slice(0, 24)}`;
    }
  } catch {}
  return `sub_${btoa(normalized).replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}`;
}

function generateClientUnsubscribeToken(): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {}
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`.slice(0, 48);
}

function isSubscriberActive(sub: Partial<AlertSubscription>): boolean {
  return (
    sub.emailVerified !== false &&
    sub.status === 'active' &&
    sub.active === true &&
    sub.consentGiven !== false &&
    !sub.unsubscribedAt
  );
}

function computeSubscriberMetrics(all: AlertSubscription[]): AlertSubscriberMetrics {
  const nowMs = Date.now();
  const thirtyDaysAgo = nowMs - 30 * 24 * 60 * 60 * 1000;
  const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
  const active = all.filter((s) => isSubscriberActive(s)).length;
  return {
    total: all.length,
    active,
    unsubscribed: all.length - active,
    newThisMonth: all.filter((s) => s.createdAt && new Date(s.createdAt).getTime() >= thirtyDaysAgo).length,
    newThisWeek: all.filter((s) => s.createdAt && new Date(s.createdAt).getTime() >= sevenDaysAgo).length
  };
}

function applyAdminFiltersAndPagination(
  list: AlertSubscription[],
  filters: {
    search?: string;
    status?: 'all' | 'active' | 'unsubscribed';
    category?: string;
    frequency?: string;
    sortBy?: 'newest' | 'oldest' | 'email_asc' | 'email_desc';
    page?: number;
    limit?: number;
  }
) {
  const metrics = computeSubscriberMetrics(list);
  let filtered = [...list];

  if (filters.search) {
    const s = filters.search.trim().toLowerCase();
    filtered = filtered.filter(
      (sub) =>
        (sub.email && sub.email.toLowerCase().includes(s)) ||
        (sub.phone && sub.phone.includes(s)) ||
        (sub.source && sub.source.toLowerCase().includes(s))
    );
  }
  if (filters.status === 'active') {
    filtered = filtered.filter((sub) => isSubscriberActive(sub));
  } else if (filters.status === 'unsubscribed') {
    filtered = filtered.filter((sub) => !isSubscriberActive(sub));
  }
  if (filters.category && filters.category !== 'all') {
    const target = filters.category.trim().toLowerCase();
    filtered = filtered.filter(
      (sub) =>
        Array.isArray(sub.categories) &&
        sub.categories.some((c) => c.toLowerCase() === target || c.toLowerCase().includes(target) || target.includes(c.toLowerCase()))
    );
  }
  if (filters.frequency && filters.frequency !== 'all') {
    const freq = filters.frequency.trim().toLowerCase();
    filtered = filtered.filter((sub) => (sub.frequency || 'daily').toLowerCase() === freq);
  }

  const sortBy = filters.sortBy || 'newest';
  filtered.sort((a, b) => {
    if (sortBy === 'oldest') return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    if (sortBy === 'email_asc') return (a.email || '').localeCompare(b.email || '');
    if (sortBy === 'email_desc') return (b.email || '').localeCompare(a.email || '');
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

  const page = Math.max(1, filters.page || 1);
  const limit = Math.max(1, filters.limit || 25);
  const total = filtered.length;
  const paginated = filtered.slice((page - 1) * limit, page * limit);

  return {
    subscribers: paginated,
    total,
    page,
    totalPages: Math.ceil(total / limit) || 1,
    metrics
  };
}

export const AlertSubscriptionsService = {
  /**
   * Subscribe an email address to Opportunity Ghana alerts.
   * Never fakes success on failed persistence; validates input & consent strictly.
   */
  async subscribe(params: SubscribeParams): Promise<SubscribeResult> {
    const normalized = normalizeEmail(params.email);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!normalized || !emailRegex.test(normalized)) {
      throw new Error('Please enter a valid email address (e.g. name@domain.com).');
    }

    const mode = params.mode === 'preferences_only' ? 'preferences_only' : 'subscribe';
    if (mode === 'subscribe' && params.consentGiven === false) {
      throw new Error('Please confirm your consent to receive Opportunity Ghana email alerts.');
    }

    if (Array.isArray(params.categories) && params.categories.length === 0) {
      throw new Error('Please select at least one opportunity category to receive relevant updates.');
    }

    const token = await getOptionalAuthToken();
    let apiError: Error | null = null;

    try {
      const response = await fetchWithTimeout('/api/alerts/subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          ...params,
          email: normalized,
          consentGiven: params.consentGiven ?? true
        })
      });

      const data = await response.json().catch(() => null);

      if (response.ok && data?.success && data?.subscriber) {
        if (isSubscriberActive(data.subscriber)) {
          this.cacheLocalSubscriber(data.subscriber);
        }
        window.dispatchEvent(new CustomEvent('alert-subscribers-changed', { detail: data.subscriber }));
        return data;
      }

      const msg = data?.error || `Subscription failed (HTTP ${response.status}).`;
      const enrichedError: any = new Error(msg);
      enrichedError.code = data?.code;
      enrichedError.status = response.status;
      if (typeof data?.retryAfterSeconds === 'number') {
        enrichedError.retryAfterSeconds = data.retryAfterSeconds;
      }
      apiError = enrichedError;
      throw apiError;
    } catch (err: any) {
      if (apiError) throw apiError;
      throw err instanceof Error ? err : new Error('Unable to reach subscription service.');
    }
  },

  /**
   * Verify email ownership using a single-use, time-limited verification token.
   */
  async verifyEmail(token: string): Promise<{
    success: boolean;
    alreadyVerified?: boolean;
    subscriber?: AlertSubscription;
    message: string;
    code?: string;
  }> {
    const cleanToken = (token || '').trim();
    if (!cleanToken || cleanToken.length < 32) {
      const err: any = new Error('This verification link is invalid or has already been used. Request a new verification email.');
      err.code = 'invalid_token';
      throw err;
    }

    const response = await fetchWithTimeout('/api/alerts/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: cleanToken })
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      const err: any = new Error(data?.error || 'This verification link is invalid or has already been used. Request a new verification email.');
      err.code = data?.code;
      err.status = response.status;
      throw err;
    }

    if (data.subscriber) {
      this.cacheLocalSubscriber(data.subscriber);
    }
    window.dispatchEvent(new CustomEvent('alert-subscribers-changed', { detail: data.subscriber }));
    return data;
  },

  /**
   * Request a fresh verification email for a pending/unverified subscription (rate-limited).
   */
  async resendVerification(email: string): Promise<{
    success: boolean;
    sent: boolean;
    alreadyVerified?: boolean;
    deliveryStatus?: 'accepted' | 'failed' | 'unconfigured';
    emailProvider?: string;
    retryAfterSeconds?: number;
    canRetry?: boolean;
    message: string;
  }> {
    const normalized = normalizeEmail(email);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!normalized || !emailRegex.test(normalized)) {
      const err: any = new Error('Please enter a valid email address (e.g. name@domain.com).');
      err.code = 'invalid_email';
      throw err;
    }

    const response = await fetchWithTimeout('/api/alerts/resend-verification', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: normalized })
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      const err: any = new Error(data?.error || 'Failed to resend verification email. Please try again.');
      err.code = data?.code;
      err.status = response.status;
      err.deliveryStatus = data?.deliveryStatus;
      err.canRetry = Boolean(data?.canRetry);
      if (typeof data?.retryAfterSeconds === 'number') {
        err.retryAfterSeconds = data.retryAfterSeconds;
      } else {
        const retryHeader = Number(response.headers.get('retry-after'));
        if (Number.isFinite(retryHeader) && retryHeader > 0) {
          err.retryAfterSeconds = Math.ceil(retryHeader);
        }
      }
      throw err;
    }

    return data;
  },

  /**
   * Fetch subscriber preference snapshot securely by cryptographic token
   */
  async getPreferencesByToken(token: string): Promise<TokenPreferencesSnapshot> {
    const cleanToken = (token || '').trim();
    if (!cleanToken || cleanToken.length < 16) {
      throw new Error('Invalid preference link.');
    }

    const response = await fetchWithTimeout(`/api/alerts/preferences?token=${encodeURIComponent(cleanToken)}`);
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success || !data?.preferences) {
      throw new Error(data?.error || 'Could not load your alert preferences.');
    }
    return data.preferences;
  },

  /**
   * Update subscriber preferences by cryptographic token.
   * Does not reactivate an unsubscribed subscriber unless reactivate=true and consentGiven=true.
   */
  async updatePreferences(params: {
    token: string;
    categories: string[];
    regions: string[];
    frequency: 'instant' | 'daily' | 'weekly';
    reactivate?: boolean;
    consentGiven?: boolean;
  }): Promise<{
    success: boolean;
    reactivated: boolean;
    message: string;
    preferences: TokenPreferencesSnapshot;
  }> {
    if (!params.categories || params.categories.length === 0) {
      throw new Error('Please select at least one opportunity category.');
    }
    if (params.reactivate && params.consentGiven !== true) {
      throw new Error('Please confirm your consent to reactivate email alerts.');
    }

    const response = await fetchWithTimeout('/api/alerts/preferences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      throw new Error(data?.error || 'Failed to update your alert preferences.');
    }

    window.dispatchEvent(new CustomEvent('alert-subscribers-changed'));
    return data;
  },

  /**
   * Unsubscribe by email or cryptographic token.
   * Never fakes success when the server/database operation fails.
   */
  async unsubscribe(
    target: string | { email?: string; token?: string }
  ): Promise<{ success: boolean; alreadyUnsubscribed?: boolean; message: string }> {
    const payload: { email?: string; token?: string } =
      typeof target === 'string'
        ? { email: normalizeEmail(target) }
        : {
            ...(target.email ? { email: normalizeEmail(target.email) } : {}),
            ...(target.token ? { token: target.token.trim() } : {})
          };

    if (!payload.token) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!payload.email || !emailRegex.test(payload.email)) {
        throw new Error('Please enter a valid email address to unsubscribe.');
      }
    }

    const authToken = await getOptionalAuthToken();
    let apiError: Error | null = null;
    let allowFirestoreFallback = false;

    try {
      const response = await fetchWithTimeout('/api/alerts/unsubscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => null);
      if (response.ok && data?.success) {
        if (payload.email) {
          const cached = this.getLocalCachedSubscribers();
          const found = cached.find((s) => s.email.toLowerCase() === payload.email);
          if (found) {
            found.status = 'unsubscribed';
            found.active = false;
            found.unsubscribedAt = data.unsubscribedAt || new Date().toISOString();
            this.cacheLocalSubscriber(found);
          }
        }
        window.dispatchEvent(new CustomEvent('alert-subscribers-changed'));
        return data;
      }

      const msg = data?.error || `Unsubscribe failed (HTTP ${response.status}).`;
      if (response.status >= 400 && response.status < 500) {
        throw new Error(msg);
      }

      apiError = new Error(msg);
      allowFirestoreFallback = response.status >= 500 || response.status === 503;
    } catch (err: any) {
      if (
        err instanceof Error &&
        (err.message.includes('No subscription found') ||
          err.message.includes('invalid') ||
          err.message.includes('Invalid') ||
          err.message.includes('valid email') ||
          err.message.includes('Unsubscribe failed'))
      ) {
        throw err;
      }
      apiError = err instanceof Error ? err : new Error('Unable to reach unsubscribe service.');
      allowFirestoreFallback = true;
    }

    // Authenticated Firestore fallback if backend persistence is unavailable
    if (allowFirestoreFallback && isFirebaseConfigured && db && auth?.currentUser) {
      try {
        const alertsRef = collection(db, 'alerts');
        const q = payload.token
          ? query(alertsRef, where('unsubscribeToken', '==', payload.token))
          : query(alertsRef, where('email', '==', payload.email!));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const now = new Date().toISOString();
          await Promise.all(
            snap.docs.map((d) =>
              setDoc(
                d.ref,
                { status: 'unsubscribed', active: false, unsubscribedAt: now, updatedAt: now },
                { merge: true }
              )
            )
          );
          window.dispatchEvent(new CustomEvent('alert-subscribers-changed'));
          return {
            success: true,
            message: 'You have been successfully unsubscribed from Opportunity Ghana email alerts.'
          };
        }
      } catch (fbErr: any) {
        console.error('[AlertSubscriptionsService] Firestore unsubscribe fallback failed:', fbErr?.message || fbErr);
      }
    }

    throw apiError || new Error('Could not process your unsubscribe request right now. Please try again.');
  },

  /**
   * Fetch subscribers for the Admin CMS with filtering, pagination, and sorting
   */
  async getAdminSubscribers(
    filters: {
      search?: string;
      status?: 'all' | 'active' | 'unsubscribed';
      category?: string;
      frequency?: string;
      sortBy?: 'newest' | 'oldest' | 'email_asc' | 'email_desc';
      page?: number;
      limit?: number;
    } = {},
    tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>
  ): Promise<AdminSubscribersResult> {
    const queryParams = new URLSearchParams();
    if (filters.search) queryParams.set('search', filters.search);
    if (filters.status && filters.status !== 'all') queryParams.set('status', filters.status);
    if (filters.category && filters.category !== 'all') queryParams.set('category', filters.category);
    if (filters.frequency && filters.frequency !== 'all') queryParams.set('frequency', filters.frequency);
    if (filters.sortBy) queryParams.set('sortBy', filters.sortBy);
    if (filters.page) queryParams.set('page', filters.page.toString());
    if (filters.limit) queryParams.set('limit', filters.limit.toString());

    const token = await getOptionalAuthToken(tokenGetter, false);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let apiData: AdminSubscribersResult | null = null;
    try {
      let response = await fetchWithTimeout(`/api/admin/alerts/subscribers?${queryParams.toString()}`, {
        headers
      });

      if (response.status === 401) {
        const freshToken = await getOptionalAuthToken(tokenGetter, true);
        if (freshToken) {
          headers['Authorization'] = `Bearer ${freshToken}`;
          response = await fetchWithTimeout(`/api/admin/alerts/subscribers?${queryParams.toString()}`, {
            headers
          });
        }
      }

      if (response.ok) {
        apiData = await response.json();
        // If server synced Firestore directly, it is authoritative
        if (apiData?.firestoreSynced) {
          return apiData;
        }
      } else if (response.status === 401 || response.status === 403) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.error || `Access restricted (${response.status}): Administrator credentials required.`);
      }
    } catch (err: any) {
      if (
        err?.message &&
        (err.message.includes('Access restricted') ||
          err.message.includes('Forbidden') ||
          err.message.includes('Administrator credentials'))
      ) {
        throw err;
      }
      console.warn('[AlertSubscriptionsService] API getAdminSubscribers note:', err);
    }

    // If API couldn't reach Firestore (e.g. uncredentialed local Admin SDK) and admin is signed into Firebase Client SDK,
    // query `alerts` collection directly and merge cleanly with any server records.
    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        const snap = await getDocs(query(collection(db, 'alerts'), firestoreLimit(1000)));
        const mergedByEmail = new Map<string, AlertSubscription>();

        if (apiData?.subscribers) {
          for (const sub of apiData.subscribers) {
            if (sub?.email) mergedByEmail.set(normalizeEmail(sub.email), sub);
          }
        }

        snap.docs.forEach((d) => {
          const data = { id: d.id, ...(d.data() as any) } as AlertSubscription;
          if (!data.email) return;
          const key = normalizeEmail(data.email);
          const prev = mergedByEmail.get(key);
          if (!prev) {
            mergedByEmail.set(key, data);
          } else {
            const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
            const curTs = new Date(data.updatedAt || data.createdAt || 0).getTime();
            if (curTs >= prevTs) mergedByEmail.set(key, { ...prev, ...data });
          }
        });

        // If filters were active on apiData, refetching unfiltered all if needed is avoided only when firestore had docs
        if (!snap.empty || !apiData) {
          const computed = applyAdminFiltersAndPagination(Array.from(mergedByEmail.values()), filters);
          return {
            success: true,
            firestoreSynced: true,
            ...computed
          };
        }
      } catch (fbErr) {
        console.warn('[AlertSubscriptionsService] Client Firestore read note:', fbErr);
      }
    }

    if (apiData) {
      return apiData;
    }

    throw new Error('Could not load alert subscribers from the server or Firestore.');
  },

  /**
   * Update subscriber status (Activate or Unsubscribe)
   */
  async updateSubscriberStatus(
    id: string,
    status: 'active' | 'unsubscribed',
    tokenGetter?: () => Promise<string | null>
  ): Promise<boolean> {
    const token = await getOptionalAuthToken(tokenGetter);
    let lastError: Error | null = null;

    try {
      const response = await fetchWithTimeout(`/api/admin/alerts/subscribers/${encodeURIComponent(id)}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ status })
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data?.success && data?.subscriber) {
        this.cacheLocalSubscriber(data.subscriber);
        window.dispatchEvent(new CustomEvent('alert-subscribers-changed', { detail: data.subscriber }));
        return true;
      }
      lastError = new Error(data?.error || `Failed to update status (HTTP ${response.status}).`);
      if (response.status === 401 || response.status === 403 || response.status === 400) {
        throw lastError;
      }
    } catch (err: any) {
      if (err === lastError) throw err;
      lastError = err instanceof Error ? err : new Error('Failed to update subscriber status.');
    }

    // Authenticated Admin Firestore fallback
    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        const now = new Date().toISOString();
        const isActive = status === 'active';
        await setDoc(
          doc(db, 'alerts', id),
          {
            status,
            active: isActive,
            unsubscribedAt: isActive ? null : now,
            updatedAt: now
          },
          { merge: true }
        );
        window.dispatchEvent(new CustomEvent('alert-subscribers-changed'));
        return true;
      } catch (fbErr: any) {
        lastError = new Error(fbErr?.message || 'Failed to update subscriber status in Firestore.');
      }
    }

    throw lastError || new Error('Failed to update subscriber status.');
  },

  /**
   * Delete subscriber record permanently (Admin explicit delete action)
   */
  async deleteSubscriber(id: string, tokenGetter?: () => Promise<string | null>): Promise<boolean> {
    const token = await getOptionalAuthToken(tokenGetter);
    let lastError: Error | null = null;

    try {
      const response = await fetchWithTimeout(`/api/admin/alerts/subscribers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
      const data = await response.json().catch(() => null);
      if (response.ok && data?.success) {
        this.removeLocalCachedSubscriber(id);
        window.dispatchEvent(new CustomEvent('alert-subscribers-changed'));
        return true;
      }
      lastError = new Error(data?.error || `Failed to delete subscriber (HTTP ${response.status}).`);
      if (response.status === 401 || response.status === 403) {
        throw lastError;
      }
    } catch (err: any) {
      if (err === lastError) throw err;
      lastError = err instanceof Error ? err : new Error('Failed to delete subscriber.');
    }

    if (isFirebaseConfigured && db && auth?.currentUser) {
      try {
        await deleteDoc(doc(db, 'alerts', id));
        this.removeLocalCachedSubscriber(id);
        window.dispatchEvent(new CustomEvent('alert-subscribers-changed'));
        return true;
      } catch (fbErr: any) {
        lastError = new Error(fbErr?.message || 'Failed to delete subscriber from Firestore.');
      }
    }

    throw lastError || new Error('Failed to delete subscriber.');
  },

  /**
   * Trigger Daily Alert Digest Dispatch to Active Subscribers
   */
  async dispatchDailyDigest(tokenGetter?: () => Promise<string | null>): Promise<any> {
    const token = await getOptionalAuthToken(tokenGetter);
    const response = await fetchWithTimeout('/api/admin/alerts/dispatch-daily', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    }, 30000);

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to dispatch daily alert digest');
    }

    return response.json();
  },

  /**
   * Export subscribers to Microsoft Excel (.xlsx)
   */
  exportToExcel(
    subscribers: AlertSubscription[],
    filenamePrefix = 'opportunity-ghana-email-subscribers',
    auditUser?: { email: string; name?: string },
    scope: 'all' | 'filtered' = 'all',
    tokenGetter?: () => Promise<string | null>
  ): string {
    const todayStr = new Date().toISOString().split('T')[0];
    const filename = `${filenamePrefix}-${todayStr}.xlsx`;
    const formatDate = (val?: string | null) =>
      val
        ? new Date(val).toLocaleString('en-GB', {
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
          })
        : '';

    const rows = subscribers.map((sub, index) => {
      const cats = Array.isArray(sub.categories) && sub.categories.length > 0 ? sub.categories.join(', ') : 'All Categories';
      const regs = Array.isArray(sub.regions) && sub.regions.length > 0 ? sub.regions.join(', ') : 'All Ghana';

      return {
        'No.': index + 1,
        'Subscriber ID': sub.id || '',
        'Email Address': sub.email,
        'Status': isSubscriberActive(sub) ? 'Active' : 'Unsubscribed',
        'Target Categories': cats,
        'Target Regions': regs,
        'Dispatch Frequency': (sub.frequency || 'Daily').toUpperCase(),
        'Subscription Source': sub.source || 'Website',
        'Consent Given': sub.consentGiven !== false ? 'Yes' : 'No',
        'Consent Date': formatDate(sub.consentTimestamp || sub.createdAt),
        'Date Subscribed': formatDate(sub.createdAt),
        'Last Updated': formatDate(sub.updatedAt),
        'Unsubscribed At': formatDate(sub.unsubscribedAt),
        'Last Alert Sent': sub.lastAlertSentAt ? formatDate(sub.lastAlertSentAt) : 'Never',
        'Total Alerts Received': sub.alertsCount || 0,
        'Unsubscribe URL': sub.unsubscribeUrl || ''
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 6 },
      { wch: 28 },
      { wch: 34 },
      { wch: 14 },
      { wch: 38 },
      { wch: 22 },
      { wch: 18 },
      { wch: 26 },
      { wch: 14 },
      { wch: 22 },
      { wch: 22 },
      { wch: 22 },
      { wch: 22 },
      { wch: 22 },
      { wch: 20 },
      { wch: 52 }
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Email Subscribers');
    XLSX.writeFile(workbook, filename, { bookType: 'xlsx' });

    AuditService.record({
      entityType: 'alert_subscribers',
      entityId: 'export_email_subscribers',
      entityTitle: `Excel Export (${scope}: ${subscribers.length} subscribers)`,
      action: 'exported',
      performedByEmail: auditUser?.email || 'admin@opportunityghana.com',
      performedByName: auditUser?.name || 'Administrator',
      details: `Generated and downloaded ${filename} containing ${subscribers.length} subscriber records.`
    });

    getOptionalAuthToken(tokenGetter)
      .then((tok) => {
        if (tok) {
          fetch('/api/admin/alerts/audit-export', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${tok}`
            },
            body: JSON.stringify({ count: subscribers.length, scope, filename })
          }).catch(() => {});
        }
      })
      .catch(() => {});

    return filename;
  },

  /**
   * Export subscribers to CSV (.csv)
   */
  exportToCsv(
    subscribers: AlertSubscription[],
    filenamePrefix = 'opportunity-ghana-email-subscribers',
    auditUser?: { email: string; name?: string },
    scope: 'all' | 'filtered' = 'all',
    tokenGetter?: () => Promise<string | null>
  ): string {
    const todayStr = new Date().toISOString().split('T')[0];
    const filename = `${filenamePrefix}-${todayStr}.csv`;

    const headers = [
      'No.',
      'Subscriber ID',
      'Email Address',
      'Status',
      'Scholarships',
      'Grants & Funding',
      'Jobs',
      'Internships',
      'Courses & Training',
      'Fellowships',
      'Admissions & Institutions',
      'Competitions',
      'Entrepreneurship',
      'Graduate Programmes',
      'Government Programmes',
      'Skills Preferences',
      'Location Preferences',
      'Dispatch Frequency',
      'Subscription Source',
      'Date Subscribed',
      'Last Updated',
      'Unsubscribe URL',
      'Consent Given',
      'Consent Timestamp',
      'Unsubscribed At'
    ];

    const escapeCsv = (val: any) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = subscribers.map((sub, index) => {
      const cats = Array.isArray(sub.categories) ? sub.categories : [];
      const has = (re: RegExp) => (cats.some((c: string) => re.test(c)) ? 'Yes' : 'No');
      const regs = Array.isArray(sub.regions) && sub.regions.length > 0 ? sub.regions.join('; ') : 'All Ghana';
      const fmtIso = (v?: string | null) => (v ? new Date(v).toISOString().replace('T', ' ').substring(0, 19) : '');

      return [
        index + 1,
        sub.id || '',
        sub.email,
        isSubscriberActive(sub) ? 'Active' : 'Unsubscribed',
        has(/scholarship/i),
        has(/grant/i),
        has(/job/i),
        has(/intern/i),
        has(/course|training/i),
        has(/fellowship/i),
        has(/admiss/i),
        has(/compet/i),
        has(/entrepreneur/i),
        has(/graduate/i),
        has(/government/i),
        has(/skill/i),
        regs,
        (sub.frequency || 'Daily').toUpperCase(),
        sub.source || 'Website',
        fmtIso(sub.createdAt),
        fmtIso(sub.updatedAt),
        sub.unsubscribeUrl || '',
        sub.consentGiven !== false ? 'Yes' : 'No',
        fmtIso(sub.consentTimestamp || sub.createdAt),
        fmtIso(sub.unsubscribedAt)
      ]
        .map(escapeCsv)
        .join(',');
    });

    const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    AuditService.record({
      entityType: 'alert_subscribers',
      entityId: 'export_email_subscribers_csv',
      entityTitle: `CSV Export (${scope}: ${subscribers.length} subscribers)`,
      action: 'exported',
      performedByEmail: auditUser?.email || 'admin@opportunityghana.com',
      performedByName: auditUser?.name || 'Administrator',
      details: `Generated and downloaded ${filename} containing ${subscribers.length} subscriber records.`
    });

    getOptionalAuthToken(tokenGetter)
      .then((tok) => {
        if (tok) {
          fetch('/api/admin/alerts/audit-export', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${tok}`
            },
            body: JSON.stringify({ count: subscribers.length, scope, filename })
          }).catch(() => {});
        }
      })
      .catch(() => {});

    return filename;
  },

  // =========================================================================
  // GOOGLE SHEETS INTEGRATION CLIENT METHODS (Resilient JSON & Token Handling)
  // =========================================================================

  async safeGoogleSheetsFetch(
    url: string,
    init: RequestInit = {},
    tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>,
    timeoutMs = 15000
  ): Promise<any> {
    const perform = async (forceRefreshToken: boolean) => {
      const token = await getOptionalAuthToken(tokenGetter, forceRefreshToken);
      const sheetsAccessToken = FirebaseAuthService.getCachedSheetsAccessToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(sheetsAccessToken ? { 'X-Google-Access-Token': sheetsAccessToken } : {})
      };
      return fetchWithTimeout(url, { ...init, headers }, timeoutMs);
    };

    let res = await perform(false);
    if (res.status === 401 && tokenGetter) {
      try {
        res = await perform(true);
      } catch {}
    }

    const rawText = await res.text();
    let parsed: any = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      const cleaned = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const snippet = cleaned ? cleaned.slice(0, 140) : 'Empty response';
      return {
        success: false,
        status: res.status,
        isNonJsonResponse: true,
        error: `Google Sheets API returned an unexpected non-JSON response (HTTP ${res.status}): "${snippet}".`
      };
    }

    if (!parsed || typeof parsed !== 'object') {
      return {
        success: false,
        status: res.status,
        error: `Google Sheets API returned an invalid response payload (HTTP ${res.status}).`
      };
    }

    return {
      ...parsed,
      success: typeof parsed.success === 'boolean' ? parsed.success : res.ok,
      status: res.status
    };
  },

  async getGoogleSheetsStatus(tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>): Promise<any> {
    return this.safeGoogleSheetsFetch('/api/admin/google-sheets/status', { method: 'GET' }, tokenGetter);
  },

  async getGoogleSheetsAuthUrl(
    tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>,
    options?: { forceConsent?: boolean }
  ): Promise<{ success: boolean; authUrl?: string; error?: string; details?: string; redirectUri?: string; code?: string }> {
    const qs = options?.forceConsent ? '?forceConsent=true' : '';
    return this.safeGoogleSheetsFetch(`/api/admin/google-sheets/auth-url${qs}`, { method: 'GET' }, tokenGetter);
  },

  async connectGoogleSheetsToken(
    accessToken: string,
    email?: string,
    tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>
  ): Promise<any> {
    return this.safeGoogleSheetsFetch(
      '/api/admin/google-sheets/connect-token',
      {
        method: 'POST',
        body: JSON.stringify({ accessToken, email })
      },
      tokenGetter
    );
  },

  async saveGoogleSheetsCredentials(
    clientId: string,
    clientSecret: string,
    tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>
  ): Promise<any> {
    return this.safeGoogleSheetsFetch(
      '/api/admin/google-sheets/config',
      {
        method: 'POST',
        body: JSON.stringify({ clientId, clientSecret })
      },
      tokenGetter
    );
  },

  async listGoogleSpreadsheets(tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>): Promise<any> {
    return this.safeGoogleSheetsFetch('/api/admin/google-sheets/spreadsheets', { method: 'GET' }, tokenGetter);
  },

  async getGoogleSpreadsheetTabs(
    spreadsheetId?: string,
    tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>
  ): Promise<any> {
    const qs = spreadsheetId ? `?spreadsheetId=${encodeURIComponent(spreadsheetId)}` : '';
    return this.safeGoogleSheetsFetch(`/api/admin/google-sheets/worksheets${qs}`, { method: 'GET' }, tokenGetter);
  },

  async createGoogleSpreadsheet(
    title?: string,
    tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>,
    sheetName?: string
  ): Promise<any> {
    return this.safeGoogleSheetsFetch(
      '/api/admin/google-sheets/create-spreadsheet',
      {
        method: 'POST',
        body: JSON.stringify({
          title: title || 'Opportunity Ghana - Email Subscribers',
          sheetName: sheetName || 'Email Subscribers'
        })
      },
      tokenGetter
    );
  },

  async selectGoogleSpreadsheet(
    spreadsheetId: string,
    sheetName?: string,
    tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>
  ): Promise<any> {
    return this.safeGoogleSheetsFetch(
      '/api/admin/google-sheets/select-spreadsheet',
      {
        method: 'POST',
        body: JSON.stringify({ spreadsheetId, sheetName })
      },
      tokenGetter
    );
  },

  async testGoogleSheetsConnection(tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>): Promise<any> {
    return this.safeGoogleSheetsFetch('/api/admin/google-sheets/test-connection', { method: 'POST' }, tokenGetter);
  },

  async syncGoogleSheets(tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>): Promise<any> {
    return this.safeGoogleSheetsFetch('/api/admin/google-sheets/sync', { method: 'POST' }, tokenGetter, 30000);
  },

  async disconnectGoogleSheets(tokenGetter?: (forceRefresh?: boolean) => Promise<string | null>): Promise<any> {
    const res = await this.safeGoogleSheetsFetch('/api/admin/google-sheets/disconnect', { method: 'POST' }, tokenGetter);
    if (res?.success) {
      FirebaseAuthService.clearCachedSheetsAccessToken();
    }
    return res;
  },

  getLocalCachedSubscribers(): AlertSubscription[] {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  },

  cacheLocalSubscriber(subscriber: AlertSubscription) {
    try {
      const existing = this.getLocalCachedSubscribers();
      const idx = existing.findIndex((s) => s.email.toLowerCase() === subscriber.email.toLowerCase());
      if (idx >= 0) {
        existing[idx] = subscriber;
      } else {
        existing.unshift(subscriber);
      }
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(existing));
    } catch {}
  },

  removeLocalCachedSubscriber(id: string) {
    try {
      const existing = this.getLocalCachedSubscribers();
      const filtered = existing.filter((s) => s.id !== id && s.email !== id);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(filtered));
    } catch {}
  }
};
