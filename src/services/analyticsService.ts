export type AnalyticsConsentStatus = 'granted' | 'denied' | 'unset';

export type AnalyticsRangePreset = 'today' | '7d' | '30d' | '90d' | '12m' | 'custom';

export type TrafficSourceCategory =
  | 'direct'
  | 'organic_search'
  | 'social_media'
  | 'referral'
  | 'campaign'
  | 'other';

export type DeviceCategory = 'desktop' | 'mobile' | 'tablet';

export interface RealtimeAnalyticsData {
  activeWindowMinutes: number;
  activeVisitors: number;
  activeSessions: number;
  popularPages: Array<{
    path: string;
    pageName: string;
    activeSessions: number;
  }>;
  devices: Array<{
    name: string;
    deviceType: DeviceCategory;
    count: number;
    percentage: number;
  }>;
  generatedAt: string;
}

export interface AnalyticsOverviewData {
  range: AnalyticsRangePreset;
  startDate: string;
  endDate: string;
  previousStartDate: string;
  previousEndDate: string;
  granularity: 'hour' | 'day' | 'week' | 'month';
  trackingStartDate: string | null;
  storageMode: 'firestore' | 'local';
  hasHistoricalComparison: boolean;
  overview: {
    totalVisitors: number;
    uniqueVisitors: number;
    returningVisitors: number;
    totalPageViews: number;
    activeSessions: number;
    totalSessions: number;
    avgSessionDurationSec: number;
    changes: {
      totalVisitorsPct: number | null;
      uniqueVisitorsPct: number | null;
      returningVisitorsPct: number | null;
      totalPageViewsPct: number | null;
      totalSessionsPct: number | null;
      avgSessionDurationPct: number | null;
    };
  };
  series: Array<{
    key: string;
    label: string;
    totalVisitors: number;
    uniqueVisitors: number;
    returningVisitors: number;
    sessions: number;
    pageViews: number;
  }>;
  topPages: Array<{
    path: string;
    pageName: string;
    category: string;
    views: number;
    percentage: number;
  }>;
  trafficSources: Array<{
    source: TrafficSourceCategory;
    label: string;
    sessions: number;
    percentage: number;
  }>;
  topReferrers: Array<{ host: string; sessions: number }>;
  topCampaigns: Array<{ campaign: string; sessions: number }>;
  audience: {
    countries: Array<{ name: string; code: string; count: number; percentage: number }>;
    regions: Array<{ name: string; count: number; percentage: number }>;
    devices: Array<{ name: string; deviceType: DeviceCategory; count: number; percentage: number }>;
    browsers: Array<{ name: string; count: number; percentage: number }>;
    operatingSystems: Array<{ name: string; count: number; percentage: number }>;
  };
  realtime: RealtimeAnalyticsData;
}

interface QueuedEvent {
  eventId: string;
  eventType: 'page_view' | 'heartbeat';
  visitorId: string;
  sessionId: string;
  pseudonymousUserId?: string;
  isReturning: boolean;
  path: string;
  pageTitle?: string;
  referrerHost?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  timestamp: string;
}

interface StoredVisitorState {
  id: string;
  firstSeenAt: number;
  lastSeenDay: string;
  expiresAt: number;
}

interface StoredSessionState {
  id: string;
  startedAt: number;
  lastActivityAt: number;
  isReturning: boolean;
  referrerHost: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
}

const CONSENT_KEY = 'og_analytics_consent';
const VISITOR_KEY = 'og_analytics_visitor';
const SESSION_KEY = 'og_analytics_session';
const LAST_PV_KEY = 'og_analytics_last_pv';

const VISITOR_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180 days
const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const DEDUPE_PV_MS = 5 * 1000; // 5 seconds
const FLUSH_DELAY_MS = 1800;

let eventQueue: QueuedEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let listenersBound = false;
let lastTrackedPathInMem = '';
let lastTrackedTimeInMem = 0;

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const rand = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  return `${prefix}_${Date.now().toString(36)}${rand.slice(0, 16)}`;
}

function safeGetLocal(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetLocal(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Storage quota/privacy mode — fail silently
  }
}

function safeRemoveLocal(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function isPrivacySignalActive(): boolean {
  if (typeof navigator === 'undefined') return false;
  const dnt = navigator.doNotTrack || (window as any)?.doNotTrack || (navigator as any)?.msDoNotTrack;
  const gpc = (navigator as any)?.globalPrivacyControl;
  return dnt === '1' || dnt === 'yes' || gpc === true;
}

export function getAnalyticsConsentStatus(): AnalyticsConsentStatus {
  const stored = safeGetLocal(CONSENT_KEY);
  if (stored === 'granted' || stored === 'denied') return stored;
  return 'unset';
}

export function setAnalyticsConsentStatus(status: 'granted' | 'denied'): void {
  safeSetLocal(CONSENT_KEY, status);
  if (status === 'denied') {
    eventQueue = [];
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    safeRemoveLocal(VISITOR_KEY);
    safeRemoveLocal(SESSION_KEY);
    safeRemoveLocal(LAST_PV_KEY);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('og-analytics-consent-changed', { detail: { status } }));
  }
}

export function canTrackAnalytics(): boolean {
  if (typeof window === 'undefined') return false;
  if (isPrivacySignalActive()) return false;
  return getAnalyticsConsentStatus() === 'granted';
}

function getUtcDayKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function extractCleanReferrerHost(): string {
  try {
    if (typeof document === 'undefined' || !document.referrer) return '';
    const refUrl = new URL(document.referrer);
    if (typeof window !== 'undefined' && refUrl.hostname === window.location.hostname) {
      return '';
    }
    return refUrl.hostname.toLowerCase().replace(/^www\./, '').slice(0, 120);
  } catch {
    return '';
  }
}

function extractUtmParams(): { source: string; medium: string; campaign: string } {
  try {
    if (typeof window === 'undefined') return { source: '', medium: '', campaign: '' };
    const params = new URLSearchParams(window.location.search);
    return {
      source: (params.get('utm_source') || '').trim().slice(0, 80),
      medium: (params.get('utm_medium') || '').trim().slice(0, 80),
      campaign: (params.get('utm_campaign') || '').trim().slice(0, 120)
    };
  } catch {
    return { source: '', medium: '', campaign: '' };
  }
}

function sanitizeClientPath(rawPath: string): string {
  if (!rawPath) return '/';
  let p = rawPath.split('?')[0].split('#')[0].trim();
  if (!p.startsWith('/')) p = `/${p}`;
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p.slice(0, 200) || '/';
}

function getOrCreateVisitorAndSession(): {
  visitorId: string;
  sessionId: string;
  isReturning: boolean;
  referrerHost: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
} {
  const now = Date.now();
  const today = getUtcDayKey(now);

  // 1. Visitor identity (shared across tabs in localStorage, 180-day TTL)
  let visitor: StoredVisitorState | null = null;
  const rawVisitor = safeGetLocal(VISITOR_KEY);
  if (rawVisitor) {
    try {
      const parsed = JSON.parse(rawVisitor) as StoredVisitorState;
      if (parsed && typeof parsed.id === 'string' && parsed.expiresAt > now) {
        visitor = parsed;
      }
    } catch {
      visitor = null;
    }
  }

  let isReturningVisitor = false;
  if (!visitor) {
    visitor = {
      id: generateId('v'),
      firstSeenAt: now,
      lastSeenDay: today,
      expiresAt: now + VISITOR_TTL_MS
    };
  } else {
    isReturningVisitor =
      visitor.lastSeenDay !== today || now - visitor.firstSeenAt > SESSION_TIMEOUT_MS;
    visitor = {
      ...visitor,
      lastSeenDay: today,
      expiresAt: now + VISITOR_TTL_MS
    };
  }
  safeSetLocal(VISITOR_KEY, JSON.stringify(visitor));

  // 2. Session identity (shared across tabs in localStorage with 30-min inactivity window)
  let session: StoredSessionState | null = null;
  const rawSession = safeGetLocal(SESSION_KEY);
  if (rawSession) {
    try {
      const parsed = JSON.parse(rawSession) as StoredSessionState;
      if (parsed && typeof parsed.id === 'string' && now - parsed.lastActivityAt <= SESSION_TIMEOUT_MS) {
        session = parsed;
      }
    } catch {
      session = null;
    }
  }

  if (!session) {
    const utm = extractUtmParams();
    session = {
      id: generateId('s'),
      startedAt: now,
      lastActivityAt: now,
      isReturning: isReturningVisitor,
      referrerHost: extractCleanReferrerHost(),
      utmSource: utm.source,
      utmMedium: utm.medium,
      utmCampaign: utm.campaign
    };
  } else {
    session = {
      ...session,
      lastActivityAt: now
    };
  }
  safeSetLocal(SESSION_KEY, JSON.stringify(session));

  return {
    visitorId: visitor.id,
    sessionId: session.id,
    isReturning: session.isReturning,
    referrerHost: session.referrerHost,
    utmSource: session.utmSource,
    utmMedium: session.utmMedium,
    utmCampaign: session.utmCampaign
  };
}

async function computePseudonymousUserId(rawUserId?: string): Promise<string | undefined> {
  if (!rawUserId) return undefined;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(`og-analytics:${rawUserId}`);
      const buf = await crypto.subtle.digest('SHA-256', data);
      const hex = Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return hex.slice(0, 24);
    }
  } catch {
    // Fallback below
  }
  return undefined;
}

function bindFlushListeners(): void {
  if (listenersBound || typeof window === 'undefined') return;
  listenersBound = true;

  window.addEventListener('pagehide', () => flushAnalyticsQueue(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushAnalyticsQueue(true);
    }
  });
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushAnalyticsQueue(false);
  }, FLUSH_DELAY_MS);
}

export function flushAnalyticsQueue(useBeacon = false): void {
  if (eventQueue.length === 0) return;
  if (!canTrackAnalytics()) {
    eventQueue = [];
    return;
  }

  const batch = eventQueue.splice(0, 25);
  const payload = JSON.stringify({ events: batch });

  try {
    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
      const sent = navigator.sendBeacon('/api/analytics/collect', blob);
      if (sent) return;
    }

    fetch('/api/analytics/collect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true
    }).catch(() => {
      // Never break app rendering if analytics fails or user is offline
    });
  } catch {
    // Fail silently
  }
}

export async function trackPageView(
  rawPath: string,
  pageTitle?: string,
  options?: { isInternalUser?: boolean; userId?: string; force?: boolean }
): Promise<void> {
  if (typeof window === 'undefined') return;
  if (options?.isInternalUser) return;
  if (!canTrackAnalytics()) return;

  const cleanPath = sanitizeClientPath(rawPath);
  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) return;

  bindFlushListeners();

  const now = Date.now();
  // Prevent duplicate page_view on rapid re-renders / reloads within 5 seconds
  if (!options?.force) {
    if (lastTrackedPathInMem === cleanPath && now - lastTrackedTimeInMem < DEDUPE_PV_MS) {
      return;
    }
    const rawLastPv = safeGetLocal(LAST_PV_KEY);
    if (rawLastPv) {
      try {
        const parsed = JSON.parse(rawLastPv) as { path: string; ts: number };
        if (parsed.path === cleanPath && now - parsed.ts < DEDUPE_PV_MS) {
          return;
        }
      } catch {
        // Ignore
      }
    }
  }

  lastTrackedPathInMem = cleanPath;
  lastTrackedTimeInMem = now;
  safeSetLocal(LAST_PV_KEY, JSON.stringify({ path: cleanPath, ts: now }));

  const ctx = getOrCreateVisitorAndSession();
  const pseudonymousUserId = await computePseudonymousUserId(options?.userId);

  eventQueue.push({
    eventId: generateId('ev'),
    eventType: 'page_view',
    visitorId: ctx.visitorId,
    sessionId: ctx.sessionId,
    ...(pseudonymousUserId ? { pseudonymousUserId } : {}),
    isReturning: ctx.isReturning,
    path: cleanPath,
    pageTitle: (pageTitle || (typeof document !== 'undefined' ? document.title : '')).slice(0, 200),
    referrerHost: ctx.referrerHost,
    utmSource: ctx.utmSource,
    utmMedium: ctx.utmMedium,
    utmCampaign: ctx.utmCampaign,
    timestamp: new Date(now).toISOString()
  });

  scheduleFlush();
}

export function trackSessionHeartbeat(
  rawPath: string,
  options?: { isInternalUser?: boolean }
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (document.visibilityState !== 'visible') return;
  if (options?.isInternalUser) return;
  if (!canTrackAnalytics()) return;

  const cleanPath = sanitizeClientPath(rawPath);
  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) return;

  const ctx = getOrCreateVisitorAndSession();
  eventQueue.push({
    eventId: generateId('hb'),
    eventType: 'heartbeat',
    visitorId: ctx.visitorId,
    sessionId: ctx.sessionId,
    isReturning: ctx.isReturning,
    path: cleanPath,
    timestamp: new Date().toISOString()
  });
  flushAnalyticsQueue(false);
}

/**
 * Admin API: fetch full Website Analytics overview.
 */
export async function fetchAdminAnalyticsOverview(
  token: string,
  params: {
    range: AnalyticsRangePreset;
    startDate?: string;
    endDate?: string;
    activeWindowMinutes?: number;
  }
): Promise<AnalyticsOverviewData> {
  const qs = new URLSearchParams({ range: params.range });
  if (params.startDate) qs.set('startDate', params.startDate);
  if (params.endDate) qs.set('endDate', params.endDate);
  if (params.activeWindowMinutes) qs.set('activeWindowMinutes', String(params.activeWindowMinutes));

  const resp = await fetch(`/api/admin/analytics/overview?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok || !payload.success) {
    throw new Error(payload.error || 'Failed to load website analytics.');
  }
  return payload.data as AnalyticsOverviewData;
}

/**
 * Admin API: fetch real-time active visitor summary.
 */
export async function fetchAdminRealtimeAnalytics(
  token: string,
  activeWindowMinutes = 5
): Promise<RealtimeAnalyticsData> {
  const qs = new URLSearchParams({ activeWindowMinutes: String(activeWindowMinutes) });
  const resp = await fetch(`/api/admin/analytics/realtime?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok || !payload.success) {
    throw new Error(payload.error || 'Failed to load real-time activity.');
  }
  return payload.data as RealtimeAnalyticsData;
}

/**
 * Admin API: delete old raw analytics events beyond retentionDays (keeps daily aggregates).
 */
export async function triggerAnalyticsCleanup(
  token: string,
  retentionDays = 90
): Promise<{ deletedEvents: number; cutoffDate: string; storageMode: 'firestore' | 'local' }> {
  const resp = await fetch('/api/admin/analytics/cleanup', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ retentionDays })
  });
  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok || !payload.success) {
    throw new Error(payload.error || 'Failed to run retention cleanup.');
  }
  return payload.data;
}
