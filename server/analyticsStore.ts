import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { adminDb, isInitialized } from './firebaseAdmin.ts';

export type TrafficSourceCategory =
  | 'direct'
  | 'organic_search'
  | 'social_media'
  | 'referral'
  | 'campaign'
  | 'other';

export type DeviceCategory = 'desktop' | 'mobile' | 'tablet';

export type AnalyticsRangePreset = 'today' | '7d' | '30d' | '90d' | '12m' | 'custom';

export interface IncomingAnalyticsEvent {
  eventId?: string;
  eventType: 'page_view' | 'heartbeat';
  visitorId: string;
  sessionId: string;
  pseudonymousUserId?: string;
  isReturning?: boolean;
  path: string;
  pageTitle?: string;
  referrerHost?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  timestamp?: string;
}

export interface AnalyticsRequestMeta {
  userAgent: string;
  headers: Record<string, string | string[] | undefined>;
  verifiedUser?: { uid: string; role: string } | null;
}

export interface AnalyticsEventRecord {
  eventId: string;
  eventType: 'page_view' | 'heartbeat';
  visitorId: string;
  sessionId: string;
  pseudonymousUserId?: string;
  isReturning: boolean;
  path: string;
  pageName: string;
  pageTitle: string;
  category: string;
  trafficSource: TrafficSourceCategory;
  referrerHost: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  deviceType: DeviceCategory;
  browser: string;
  os: string;
  country: string;
  region: string;
  dateKey: string;
  timestamp: string;
}

export interface AnalyticsSessionRecord {
  sessionId: string;
  visitorId: string;
  pseudonymousUserId?: string;
  isReturning: boolean;
  startedAt: string;
  lastActivityAt: string;
  dateKey: string;
  durationSec: number;
  pageViews: number;
  entryPath: string;
  currentPath: string;
  currentPageName: string;
  trafficSource: TrafficSourceCategory;
  referrerHost: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  deviceType: DeviceCategory;
  browser: string;
  os: string;
  country: string;
  region: string;
}

export interface PageAggregateEntry {
  path: string;
  pageName: string;
  category: string;
  views: number;
}

export interface HourlyBucket {
  visitors: number;
  uniqueVisitors: number;
  sessions: number;
  pageViews: number;
  visitorHashes: string[];
}

export interface DailyAnalyticsDoc {
  dateKey: string;
  totalVisitors: number;
  uniqueVisitors: number;
  returningVisitors: number;
  totalPageViews: number;
  sessions: number;
  totalDurationSec: number;
  durationSessions: number;
  /** Pseudonymous hashed visitor IDs seen this day (capped to protect doc size) */
  visitorHashes: string[];
  returningVisitorHashes: string[];
  /** Hourly buckets keyed "00".."23" (UTC) */
  hourly: Record<string, HourlyBucket>;
  pages: Record<string, PageAggregateEntry>;
  sources: Record<TrafficSourceCategory, number>;
  referrerHosts: Record<string, number>;
  utmCampaigns: Record<string, number>;
  countries: Record<string, number>;
  regions: Record<string, number>;
  devices: Record<DeviceCategory, number>;
  browsers: Record<string, number>;
  operatingSystems: Record<string, number>;
  updatedAt: string;
}

export interface AnalyticsOverviewResponse {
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
  realtime: RealtimeAnalyticsResponse;
}

export interface RealtimeAnalyticsResponse {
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

export const ANALYTICS_COLLECTIONS = {
  events: 'website_analytics_events',
  sessions: 'website_analytics_sessions',
  daily: 'website_analytics_daily'
} as const;

const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const DUPLICATE_PAGEVIEW_WINDOW_MS = 5 * 1000; // 5 seconds
const MAX_LOCAL_EVENTS = 5000;
const MAX_LOCAL_SESSIONS = 3000;
const MAX_VISITOR_HASHES_PER_DAY = 5000;
const MAX_MAP_KEYS = 80;

const BOT_UA_PATTERN =
  /(googlebot|bingbot|bingpreview|slurp|duckduckbot|baiduspider|yandex|sogou|exabot|ia_archiver|semrush|ahrefs|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|ccbot|applebot|facebookexternalhit|facebot|twitterbot|linkedinbot|whatsapp|telegrambot|slackbot|discordbot|pinterest|mediapartners-google|adsbot-google|apis-google|feedfetcher|googleother|google-inspectiontool|headlesschrome|phantomjs|puppeteer|playwright|selenium|curl\/|wget\/|python-requests|go-http-client|java\/|okhttp|axios\/|node-fetch|libwww-perl|uptime|pingdom|statuscake|datadog|newrelic|gtmetrix|lighthouse|\bbot\b|\bcrawler\b|\bspider\b|bot\/)/i;

const SEARCH_ENGINE_HOSTS = [
  'google.',
  'bing.com',
  'yahoo.',
  'duckduckgo.com',
  'yandex.',
  'baidu.com',
  'ecosia.org',
  'brave.com',
  'ask.com',
  'aol.com',
  'startpage.com'
];

const SOCIAL_HOSTS = [
  'facebook.com',
  'fb.com',
  'fb.me',
  'm.facebook.com',
  'l.facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  't.co',
  'linkedin.com',
  'lnkd.in',
  'youtube.com',
  'youtu.be',
  'tiktok.com',
  'pinterest.',
  'reddit.com',
  'snapchat.com',
  'threads.net',
  'whatsapp.com',
  'telegram.org',
  't.me'
];

const COUNTRY_NAME_MAP: Record<string, string> = {
  GH: 'Ghana',
  NG: 'Nigeria',
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  DE: 'Germany',
  NL: 'Netherlands',
  FR: 'France',
  KE: 'Kenya',
  ZA: 'South Africa',
  CI: "Côte d'Ivoire",
  TG: 'Togo',
  BF: 'Burkina Faso',
  SL: 'Sierra Leone',
  LR: 'Liberia',
  CM: 'Cameroon',
  UG: 'Uganda',
  RW: 'Rwanda',
  EG: 'Egypt',
  IN: 'India',
  CN: 'China',
  AU: 'Australia',
  IT: 'Italy',
  ES: 'Spain',
  CH: 'Switzerland',
  SE: 'Sweden',
  NO: 'Norway',
  IE: 'Ireland',
  BE: 'Belgium',
  AE: 'United Arab Emirates',
  QA: 'Qatar',
  JP: 'Japan',
  BR: 'Brazil'
};

const SOURCE_LABELS: Record<TrafficSourceCategory, string> = {
  direct: 'Direct',
  organic_search: 'Organic Search',
  social_media: 'Social Media',
  referral: 'Referral',
  campaign: 'Campaigns',
  other: 'Other'
};

const DEVICE_LABELS: Record<DeviceCategory, string> = {
  desktop: 'Desktop',
  mobile: 'Mobile',
  tablet: 'Tablet'
};

const ANALYTICS_SALT =
  process.env.ANALYTICS_HASH_SALT || 'opportunity-ghana-privacy-analytics-v1';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LOCAL_FILES = {
  events: path.join(DATA_DIR, 'website_analytics_events.json'),
  sessions: path.join(DATA_DIR, 'website_analytics_sessions.json'),
  daily: path.join(DATA_DIR, 'website_analytics_daily.json')
};

// In-memory deduplication & persistence cache (used for local fallback + fast dup check)
const recentPageViewKeys = new Map<string, number>();
const seenEventIds = new Map<string, number>();

let localLoaded = false;
let localEvents: AnalyticsEventRecord[] = [];
let localSessions = new Map<string, AnalyticsSessionRecord>();
let localDaily = new Map<string, DailyAnalyticsDoc>();

function ensureDataDir(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // Serverless read-only FS
  }
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      if (raw.trim()) return JSON.parse(raw) as T;
    }
  } catch {
    // Ignore corrupt local file and use fallback
  }
  return fallback;
}

function writeJsonFile(filePath: string, value: unknown): void {
  try {
    ensureDataDir();
    fs.writeFileSync(filePath, JSON.stringify(value), 'utf8');
  } catch {
    // Read-only FS in serverless — ignore gracefully
  }
}

function ensureLocalLoaded(): void {
  if (localLoaded) return;
  localLoaded = true;
  localEvents = readJsonFile<AnalyticsEventRecord[]>(LOCAL_FILES.events, []);
  const sessionsArr = readJsonFile<AnalyticsSessionRecord[]>(LOCAL_FILES.sessions, []);
  localSessions = new Map(sessionsArr.map((s) => [s.sessionId, s]));
  const dailyObj = readJsonFile<Record<string, DailyAnalyticsDoc>>(LOCAL_FILES.daily, {});
  localDaily = new Map(Object.entries(dailyObj));
}

function persistLocalState(): void {
  if (localEvents.length > MAX_LOCAL_EVENTS) {
    localEvents = localEvents.slice(localEvents.length - MAX_LOCAL_EVENTS);
  }
  if (localSessions.size > MAX_LOCAL_SESSIONS) {
    const sorted = Array.from(localSessions.values()).sort((a, b) =>
      a.lastActivityAt.localeCompare(b.lastActivityAt)
    );
    const keep = sorted.slice(sorted.length - MAX_LOCAL_SESSIONS);
    localSessions = new Map(keep.map((s) => [s.sessionId, s]));
  }
  writeJsonFile(LOCAL_FILES.events, localEvents);
  writeJsonFile(LOCAL_FILES.sessions, Array.from(localSessions.values()));
  writeJsonFile(LOCAL_FILES.daily, Object.fromEntries(localDaily.entries()));
}

/**
 * Pure helper: clears in-memory & dedup state (used in isolated tests).
 */
export function _resetAnalyticsStateForTests(): void {
  recentPageViewKeys.clear();
  seenEventIds.clear();
  localEvents = [];
  localSessions = new Map();
  localDaily = new Map();
  localLoaded = true;
}

/**
 * Pure helper: converts an internal user ID into a short pseudonymous SHA-256 HMAC.
 */
export function hashPseudonymousId(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return crypto
    .createHmac('sha256', ANALYTICS_SALT)
    .update(raw.trim())
    .digest('hex')
    .slice(0, 24);
}

/**
 * Pure helper: filters obvious automated bots, crawlers, and synthetic monitors.
 */
export function isBotUserAgent(ua: string): boolean {
  if (!ua || typeof ua !== 'string') return true;
  const trimmed = ua.trim();
  if (trimmed.length < 12) return true;
  return BOT_UA_PATTERN.test(trimmed);
}

/**
 * Pure helper: parses device category, browser, and OS from a User-Agent string.
 */
export function parseUserAgent(ua: string): {
  deviceType: DeviceCategory;
  browser: string;
  os: string;
} {
  const s = ua || '';

  // Device detection
  let deviceType: DeviceCategory = 'desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(s)) {
    deviceType = 'tablet';
  } else if (/mobi|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini|windows phone/i.test(s)) {
    deviceType = 'mobile';
  }

  // Browser detection (order matters — Edge/Opera/Samsung contain Chrome)
  let browser = 'Other';
  if (/edg(e|a|ios)?\//i.test(s)) {
    browser = 'Edge';
  } else if (/opr\/|opera/i.test(s)) {
    browser = 'Opera';
  } else if (/samsungbrowser\//i.test(s)) {
    browser = 'Samsung Internet';
  } else if (/ucbrowser\//i.test(s)) {
    browser = 'UC Browser';
  } else if (/firefox|fxios/i.test(s)) {
    browser = 'Firefox';
  } else if (/chrome|crios/i.test(s)) {
    browser = 'Chrome';
  } else if (/safari/i.test(s) && !/chrome|crios|android/i.test(s)) {
    browser = 'Safari';
  }

  // OS detection
  let os = 'Other';
  if (/windows nt|win32|win64/i.test(s)) {
    os = 'Windows';
  } else if (/iphone|ipad|ipod|cpu os/i.test(s)) {
    os = 'iOS';
  } else if (/android/i.test(s)) {
    os = 'Android';
  } else if (/mac os x|macintosh/i.test(s)) {
    os = 'macOS';
  } else if (/cros/i.test(s)) {
    os = 'ChromeOS';
  } else if (/linux/i.test(s)) {
    os = 'Linux';
  }

  return { deviceType, browser, os };
}

/**
 * Pure helper: strips query strings, fragments, and sensitive tokens from page paths.
 */
export function sanitizeAnalyticsPath(rawPath: string): string {
  if (!rawPath || typeof rawPath !== 'string') return '/';
  let cleaned = rawPath.trim();

  // Reject full URLs with external origins by extracting pathname only
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      cleaned = new URL(cleaned).pathname;
    } catch {
      cleaned = '/';
    }
  }

  // Strip query string and hash fragment completely to never capture tokens/search PII
  const qIdx = cleaned.indexOf('?');
  if (qIdx >= 0) cleaned = cleaned.slice(0, qIdx);
  const hIdx = cleaned.indexOf('#');
  if (hIdx >= 0) cleaned = cleaned.slice(0, hIdx);

  // Strip control characters and collapse slashes
  cleaned = cleaned.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\/{2,}/g, '/');
  if (!cleaned.startsWith('/')) cleaned = `/${cleaned}`;

  // Remove trailing slash except for root
  if (cleaned.length > 1 && cleaned.endsWith('/')) {
    cleaned = cleaned.slice(0, -1);
  }

  // Redact email-like segments or long random tokens
  cleaned = cleaned
    .split('/')
    .map((seg) => {
      if (!seg) return '';
      if (seg.includes('@')) return ':redacted';
      if (seg.length > 64) return seg.slice(0, 64);
      return seg;
    })
    .join('/');

  return cleaned.slice(0, 200) || '/';
}

/**
 * Pure helper: returns true for internal admin routes that must never be tracked.
 */
export function isExcludedAdminPath(pathValue: string): boolean {
  const sanitized = sanitizeAnalyticsPath(pathValue).toLowerCase();
  return sanitized === '/admin' || sanitized.startsWith('/admin/');
}

/**
 * Pure helper: extracts a clean referring hostname only (never full URL with query params).
 */
export function sanitizeReferrerHost(rawReferrer: string | undefined): string {
  if (!rawReferrer || typeof rawReferrer !== 'string') return '';
  let input = rawReferrer.trim().toLowerCase();
  if (!input) return '';

  if (/^https?:\/\//.test(input)) {
    try {
      input = new URL(input).hostname.toLowerCase();
    } catch {
      return '';
    }
  } else {
    input = input.split('/')[0].split('?')[0].split('#')[0].split(':')[0];
  }

  input = input.replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '').slice(0, 120);
  if (!input || !input.includes('.')) return '';
  return input;
}

/**
 * Pure helper: categorizes traffic source without storing sensitive full URLs.
 */
export function classifyTrafficSource(
  referrerHost: string | undefined,
  utm: { source?: string; medium?: string; campaign?: string } = {}
): TrafficSourceCategory {
  const utmSource = (utm.source || '').trim().toLowerCase();
  const utmMedium = (utm.medium || '').trim().toLowerCase();
  const utmCampaign = (utm.campaign || '').trim().toLowerCase();

  if (utmCampaign || utmSource || utmMedium) {
    if (
      utmMedium === 'cpc' ||
      utmMedium === 'ppc' ||
      utmMedium === 'paid' ||
      utmMedium === 'email' ||
      utmMedium === 'newsletter' ||
      utmMedium === 'campaign' ||
      utmMedium === 'banner' ||
      utmMedium === 'display' ||
      utmCampaign.length > 0
    ) {
      return 'campaign';
    }
    if (utmMedium === 'social' || utmMedium === 'social-media') {
      return 'social_media';
    }
    if (utmMedium === 'organic') {
      return 'organic_search';
    }
  }

  const host = sanitizeReferrerHost(referrerHost);
  if (!host) {
    return utmSource ? 'other' : 'direct';
  }

  // Self-referrals count as direct
  if (host === 'opportunityghana.site' || host.endsWith('.opportunityghana.site')) {
    return 'direct';
  }

  if (SEARCH_ENGINE_HOSTS.some((needle) => host.includes(needle))) {
    return 'organic_search';
  }

  if (SOCIAL_HOSTS.some((needle) => host === needle || host.endsWith(`.${needle}`) || host.includes(needle))) {
    return 'social_media';
  }

  return 'referral';
}

/**
 * Pure helper: maps route paths to human-readable page names and content categories.
 */
export function classifyPageCategory(rawPath: string): {
  pageName: string;
  category: string;
} {
  const p = sanitizeAnalyticsPath(rawPath).toLowerCase();

  if (p === '/') return { pageName: 'Homepage', category: 'Homepage' };
  if (p === '/scholarships') return { pageName: 'Scholarships', category: 'Scholarships' };
  if (p === '/jobs') return { pageName: 'Jobs', category: 'Jobs' };
  if (p === '/internships') return { pageName: 'Internships', category: 'Internships' };
  if (p === '/opportunities') return { pageName: 'Opportunities Directory', category: 'Opportunities' };
  if (p.startsWith('/opportunities/')) return { pageName: 'Opportunity Detail', category: 'Opportunities' };
  if (p === '/resources' || p === '/courses' || p === '/free-courses') {
    return { pageName: 'Courses & Training', category: 'Courses & Training' };
  }
  if (p.startsWith('/resources/') || p.startsWith('/courses/') || p.startsWith('/course/')) {
    return { pageName: 'Resource Detail', category: 'Resources' };
  }
  if (p === '/careers' || p === '/skills') return { pageName: 'Skills & Careers', category: 'Skills' };
  if (p.startsWith('/skills/') || p.startsWith('/careers/')) {
    return { pageName: 'Skill Detail', category: 'Skills' };
  }
  if (p === '/admissions' || p === '/institutions') {
    return { pageName: 'Admissions & Institutions', category: 'Admissions' };
  }
  if (p.startsWith('/institutions/')) return { pageName: 'Institution Detail', category: 'Admissions' };
  if (p === '/categories') return { pageName: 'Categories', category: 'Categories' };
  if (p === '/submit-content') return { pageName: 'Submit Content Manual', category: 'Submissions' };
  if (p.startsWith('/submit-content/')) return { pageName: 'Submit Content Form', category: 'Submissions' };
  if (p === '/my-submissions') return { pageName: 'My Submissions', category: 'Submissions' };
  if (p.startsWith('/my-submissions/')) return { pageName: 'Edit Submission', category: 'Submissions' };
  if (p === '/profile') return { pageName: 'User Profile', category: 'User Account' };
  if (p === '/saved') return { pageName: 'Saved Opportunities', category: 'User Account' };
  if (p === '/notifications') return { pageName: 'Notifications', category: 'User Account' };
  if (p === '/alerts') return { pageName: 'Opportunity Alerts', category: 'Alerts' };
  if (p === '/tools') return { pageName: 'Student Tools', category: 'Tools' };
  if (p === '/about') return { pageName: 'About Opportunity Ghana', category: 'About' };
  if (p === '/success-stories' || p.startsWith('/success-stories/')) {
    return { pageName: 'Success Stories', category: 'Success Stories' };
  }
  if (p === '/login' || p === '/signup' || p === '/forgot-password' || p === '/reset-password') {
    return { pageName: 'Account Access', category: 'Authentication' };
  }

  return { pageName: p, category: 'Other' };
}

function getHeaderString(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const value = headers[name] ?? headers[name.toLowerCase()];
  if (!value) return '';
  const raw = Array.isArray(value) ? value[0] : value;
  return (raw || '').split(',')[0].trim();
}

/**
 * Pure helper: extracts coarse country & region strictly from trusted proxy/CDN geo headers.
 * Never fabricates Ghana from Accept-Language, timezone, or domain.
 */
export function extractGeoFromHeaders(
  headers: Record<string, string | string[] | undefined>
): { country: string; countryCode: string; region: string } {
  const rawCode = (
    getHeaderString(headers, 'x-vercel-ip-country') ||
    getHeaderString(headers, 'cf-ipcountry') ||
    getHeaderString(headers, 'x-geo-country') ||
    getHeaderString(headers, 'x-appengine-country') ||
    ''
  )
    .toUpperCase()
    .trim();

  const validCode = /^[A-Z]{2}$/.test(rawCode) && rawCode !== 'XX' && rawCode !== 'T1' ? rawCode : '';

  const rawRegion = (
    getHeaderString(headers, 'x-vercel-ip-country-region') ||
    getHeaderString(headers, 'cf-region') ||
    getHeaderString(headers, 'x-geo-region') ||
    getHeaderString(headers, 'x-appengine-region') ||
    ''
  )
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 64);

  if (!validCode) {
    return { country: 'Unknown', countryCode: 'UN', region: rawRegion || 'Unknown' };
  }

  return {
    country: COUNTRY_NAME_MAP[validCode] || validCode,
    countryCode: validCode,
    region: rawRegion || 'Unknown'
  };
}

function sanitizeShortToken(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[^a-zA-Z0-9_.:-]/g, '').trim().slice(0, maxLen);
}

function sanitizeShortText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function getUtcHourKey(date: Date): string {
  return String(date.getUTCHours()).padStart(2, '0');
}

function createEmptyDailyDoc(dateKey: string): DailyAnalyticsDoc {
  return {
    dateKey,
    totalVisitors: 0,
    uniqueVisitors: 0,
    returningVisitors: 0,
    totalPageViews: 0,
    sessions: 0,
    totalDurationSec: 0,
    durationSessions: 0,
    visitorHashes: [],
    returningVisitorHashes: [],
    hourly: {},
    pages: {},
    sources: {
      direct: 0,
      organic_search: 0,
      social_media: 0,
      referral: 0,
      campaign: 0,
      other: 0
    },
    referrerHosts: {},
    utmCampaigns: {},
    countries: {},
    regions: {},
    devices: { desktop: 0, mobile: 0, tablet: 0 },
    browsers: {},
    operatingSystems: {},
    updatedAt: new Date().toISOString()
  };
}

function incrementCappedMap(map: Record<string, number>, key: string, delta = 1): void {
  const safeKey = key || 'Unknown';
  if (safeKey in map) {
    map[safeKey] = (map[safeKey] || 0) + delta;
    return;
  }
  if (Object.keys(map).length >= MAX_MAP_KEYS) {
    map['Other'] = (map['Other'] || 0) + delta;
    return;
  }
  map[safeKey] = delta;
}

function pruneDedupeMaps(nowMs: number): void {
  if (recentPageViewKeys.size > 4000) {
    for (const [key, ts] of recentPageViewKeys.entries()) {
      if (nowMs - ts > DUPLICATE_PAGEVIEW_WINDOW_MS * 4) recentPageViewKeys.delete(key);
    }
  }
  if (seenEventIds.size > 6000) {
    for (const [key, ts] of seenEventIds.entries()) {
      if (nowMs - ts > 10 * 60 * 1000) seenEventIds.delete(key);
    }
  }
}

/**
 * Normalizes a Firestore or local DailyAnalyticsDoc to guarantee all keys exist.
 */
function normalizeDailyDoc(dateKey: string, raw?: Partial<DailyAnalyticsDoc> | null): DailyAnalyticsDoc {
  const base = createEmptyDailyDoc(dateKey);
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    dateKey,
    visitorHashes: Array.isArray(raw.visitorHashes) ? raw.visitorHashes : [],
    returningVisitorHashes: Array.isArray(raw.returningVisitorHashes) ? raw.returningVisitorHashes : [],
    hourly: raw.hourly && typeof raw.hourly === 'object' ? raw.hourly : {},
    pages: raw.pages && typeof raw.pages === 'object' ? raw.pages : {},
    sources: { ...base.sources, ...(raw.sources || {}) },
    referrerHosts: raw.referrerHosts && typeof raw.referrerHosts === 'object' ? raw.referrerHosts : {},
    utmCampaigns: raw.utmCampaigns && typeof raw.utmCampaigns === 'object' ? raw.utmCampaigns : {},
    countries: raw.countries && typeof raw.countries === 'object' ? raw.countries : {},
    regions: raw.regions && typeof raw.regions === 'object' ? raw.regions : {},
    devices: { ...base.devices, ...(raw.devices || {}) },
    browsers: raw.browsers && typeof raw.browsers === 'object' ? raw.browsers : {},
    operatingSystems: raw.operatingSystems && typeof raw.operatingSystems === 'object' ? raw.operatingSystems : {}
  };
}

/**
 * Applies a validated event onto session and daily aggregate records (pure mutation helper).
 */
export function applyEventToAggregates(
  event: AnalyticsEventRecord,
  existingSession: AnalyticsSessionRecord | null,
  daily: DailyAnalyticsDoc
): { session: AnalyticsSessionRecord; daily: DailyAnalyticsDoc; isNewSession: boolean } {
  const eventMs = Date.parse(event.timestamp) || Date.now();
  const isNewSession =
    !existingSession ||
    eventMs - (Date.parse(existingSession.lastActivityAt) || 0) > SESSION_TIMEOUT_MS;

  let session: AnalyticsSessionRecord;
  let durationDeltaSec = 0;
  let becameDurationSession = false;

  if (isNewSession) {
    session = {
      sessionId: event.sessionId,
      visitorId: event.visitorId,
      ...(event.pseudonymousUserId ? { pseudonymousUserId: event.pseudonymousUserId } : {}),
      isReturning: event.isReturning,
      startedAt: event.timestamp,
      lastActivityAt: event.timestamp,
      dateKey: event.dateKey,
      durationSec: 0,
      pageViews: event.eventType === 'page_view' ? 1 : 0,
      entryPath: event.path,
      currentPath: event.path,
      currentPageName: event.pageName,
      trafficSource: event.trafficSource,
      referrerHost: event.referrerHost,
      utmSource: event.utmSource,
      utmMedium: event.utmMedium,
      utmCampaign: event.utmCampaign,
      deviceType: event.deviceType,
      browser: event.browser,
      os: event.os,
      country: event.country,
      region: event.region
    };
  } else {
    const startMs = Date.parse(existingSession.startedAt) || eventMs;
    const prevDuration = Math.max(0, existingSession.durationSec || 0);
    // Cap a single session's tracked active duration at 4 hours to prevent idle-tab skew
    const nextDuration = Math.min(14400, Math.max(prevDuration, Math.round((eventMs - startMs) / 1000)));
    durationDeltaSec = nextDuration - prevDuration;
    becameDurationSession = prevDuration === 0 && nextDuration > 0;

    session = {
      ...existingSession,
      lastActivityAt: eventMs >= (Date.parse(existingSession.lastActivityAt) || 0) ? event.timestamp : existingSession.lastActivityAt,
      durationSec: nextDuration,
      pageViews: (existingSession.pageViews || 0) + (event.eventType === 'page_view' ? 1 : 0),
      currentPath: event.eventType === 'page_view' ? event.path : existingSession.currentPath,
      currentPageName: event.eventType === 'page_view' ? event.pageName : existingSession.currentPageName,
      ...(event.pseudonymousUserId && !existingSession.pseudonymousUserId
        ? { pseudonymousUserId: event.pseudonymousUserId }
        : {})
    };
  }

  const hourKey = getUtcHourKey(new Date(eventMs));
  if (!daily.hourly[hourKey]) {
    daily.hourly[hourKey] = {
      visitors: 0,
      uniqueVisitors: 0,
      sessions: 0,
      pageViews: 0,
      visitorHashes: []
    };
  }
  const hourBucket = daily.hourly[hourKey];

  const vHash = hashPseudonymousId(event.visitorId);
  const alreadySeenToday = daily.visitorHashes.includes(vHash);

  if (isNewSession) {
    daily.sessions += 1;
    hourBucket.sessions += 1;
    daily.totalVisitors += 1;
    hourBucket.visitors += 1;
    daily.sources[event.trafficSource] = (daily.sources[event.trafficSource] || 0) + 1;
    if (event.referrerHost) incrementCappedMap(daily.referrerHosts, event.referrerHost, 1);
    if (event.utmCampaign) incrementCappedMap(daily.utmCampaigns, event.utmCampaign, 1);
    incrementCappedMap(daily.countries, event.country, 1);
    if (event.region && event.region !== 'Unknown') {
      incrementCappedMap(daily.regions, event.region, 1);
    }
    daily.devices[event.deviceType] = (daily.devices[event.deviceType] || 0) + 1;
    incrementCappedMap(daily.browsers, event.browser, 1);
    incrementCappedMap(daily.operatingSystems, event.os, 1);
  }

  if (!alreadySeenToday) {
    daily.uniqueVisitors += 1;
    if (daily.visitorHashes.length < MAX_VISITOR_HASHES_PER_DAY) {
      daily.visitorHashes.push(vHash);
    }
    if (event.isReturning) {
      daily.returningVisitors += 1;
      if (daily.returningVisitorHashes.length < MAX_VISITOR_HASHES_PER_DAY) {
        daily.returningVisitorHashes.push(vHash);
      }
    }
  } else if (event.isReturning && !daily.returningVisitorHashes.includes(vHash)) {
    daily.returningVisitors += 1;
    if (daily.returningVisitorHashes.length < MAX_VISITOR_HASHES_PER_DAY) {
      daily.returningVisitorHashes.push(vHash);
    }
  }

  if (!hourBucket.visitorHashes.includes(vHash)) {
    hourBucket.uniqueVisitors += 1;
    if (hourBucket.visitorHashes.length < 1500) {
      hourBucket.visitorHashes.push(vHash);
    }
  }

  if (event.eventType === 'page_view') {
    daily.totalPageViews += 1;
    hourBucket.pageViews += 1;

    const pageKey = event.path;
    if (daily.pages[pageKey]) {
      daily.pages[pageKey].views += 1;
    } else if (Object.keys(daily.pages).length < 150) {
      daily.pages[pageKey] = {
        path: event.path,
        pageName: event.pageName,
        category: event.category,
        views: 1
      };
    }
  }

  if (durationDeltaSec > 0) {
    daily.totalDurationSec += durationDeltaSec;
  }
  if (becameDurationSession) {
    daily.durationSessions += 1;
  }

  daily.updatedAt = new Date().toISOString();
  return { session, daily, isNewSession };
}

/**
 * Validates, filters bots/admins, deduplicates, and records a batch of analytics events.
 */
export async function recordAnalyticsBatch(
  rawEvents: IncomingAnalyticsEvent[],
  meta: AnalyticsRequestMeta
): Promise<{ accepted: number; ignored: number; reason?: string }> {
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) {
    return { accepted: 0, ignored: 0 };
  }

  // Filter bots/crawlers server-side
  if (isBotUserAgent(meta.userAgent)) {
    return { accepted: 0, ignored: rawEvents.length, reason: 'bot_filtered' };
  }

  // Exclude authenticated admin/editor internal activity
  if (
    meta.verifiedUser &&
    (meta.verifiedUser.role === 'admin' || meta.verifiedUser.role === 'editor')
  ) {
    return { accepted: 0, ignored: rawEvents.length, reason: 'admin_excluded' };
  }

  const nowMs = Date.now();
  pruneDedupeMaps(nowMs);

  const parsedUa = parseUserAgent(meta.userAgent);
  const geo = extractGeoFromHeaders(meta.headers);
  const verifiedPseudoUid = meta.verifiedUser?.uid
    ? hashPseudonymousId(meta.verifiedUser.uid)
    : undefined;

  const validated: AnalyticsEventRecord[] = [];
  let ignored = 0;

  for (const raw of rawEvents.slice(0, 25)) {
    if (!raw || (raw.eventType !== 'page_view' && raw.eventType !== 'heartbeat')) {
      ignored += 1;
      continue;
    }

    const visitorId = sanitizeShortToken(raw.visitorId, 96);
    const sessionId = sanitizeShortToken(raw.sessionId, 96);
    if (visitorId.length < 8 || sessionId.length < 8) {
      ignored += 1;
      continue;
    }

    const cleanPath = sanitizeAnalyticsPath(raw.path);
    if (isExcludedAdminPath(cleanPath)) {
      ignored += 1;
      continue;
    }

    // Event idempotency check
    const eventId =
      sanitizeShortToken(raw.eventId, 128) ||
      crypto.randomUUID();
    if (seenEventIds.has(eventId)) {
      ignored += 1;
      continue;
    }

    // Duplicate page view window check (rapid reload / double-effect guard)
    if (raw.eventType === 'page_view') {
      const dedupeKey = `${sessionId}::${cleanPath}`;
      const lastTs = recentPageViewKeys.get(dedupeKey);
      if (lastTs && nowMs - lastTs < DUPLICATE_PAGEVIEW_WINDOW_MS) {
        ignored += 1;
        continue;
      }
      recentPageViewKeys.set(dedupeKey, nowMs);
    }

    seenEventIds.set(eventId, nowMs);

    const tsDate = new Date(
      raw.timestamp && !Number.isNaN(Date.parse(raw.timestamp)) && Math.abs(Date.parse(raw.timestamp) - nowMs) < 10 * 60 * 1000
        ? Date.parse(raw.timestamp)
        : nowMs
    );
    const timestamp = tsDate.toISOString();
    const dateKey = toUtcDateKey(tsDate);

    const referrerHost = sanitizeReferrerHost(raw.referrerHost);
    const utmSource = sanitizeShortText(raw.utmSource, 80);
    const utmMedium = sanitizeShortText(raw.utmMedium, 80);
    const utmCampaign = sanitizeShortText(raw.utmCampaign, 120);
    const trafficSource = classifyTrafficSource(referrerHost, {
      source: utmSource,
      medium: utmMedium,
      campaign: utmCampaign
    });

    const { pageName, category } = classifyPageCategory(cleanPath);
    const pageTitle = sanitizeShortText(raw.pageTitle, 200) || pageName;
    const pseudoUid = verifiedPseudoUid || sanitizeShortToken(raw.pseudonymousUserId, 64) || undefined;

    validated.push({
      eventId,
      eventType: raw.eventType,
      visitorId,
      sessionId,
      ...(pseudoUid ? { pseudonymousUserId: pseudoUid } : {}),
      isReturning: raw.isReturning === true,
      path: cleanPath,
      pageName,
      pageTitle,
      category,
      trafficSource,
      referrerHost,
      utmSource,
      utmMedium,
      utmCampaign,
      deviceType: parsedUa.deviceType,
      browser: parsedUa.browser,
      os: parsedUa.os,
      country: geo.country,
      region: geo.region,
      dateKey,
      timestamp
    });
  }

  if (validated.length === 0) {
    return { accepted: 0, ignored };
  }

  // Write to Firestore when Admin SDK is credentialed (production); otherwise local JSON fallback
  if (adminDb && isInitialized) {
    try {
      const db = adminDb;
      for (const evt of validated) {
        await db.runTransaction(async (tx) => {
          const eventRef = db.collection(ANALYTICS_COLLECTIONS.events).doc(evt.eventId);
          const sessionRef = db.collection(ANALYTICS_COLLECTIONS.sessions).doc(evt.sessionId);
          const dailyRef = db.collection(ANALYTICS_COLLECTIONS.daily).doc(evt.dateKey);

          const [existingEvent, existingSessionSnap, existingDailySnap] = await Promise.all([
            tx.get(eventRef),
            tx.get(sessionRef),
            tx.get(dailyRef)
          ]);

          if (existingEvent.exists) return;

          const existingSession = existingSessionSnap.exists
            ? (existingSessionSnap.data() as AnalyticsSessionRecord)
            : null;
          const dailyDoc = normalizeDailyDoc(
            evt.dateKey,
            existingDailySnap.exists ? (existingDailySnap.data() as Partial<DailyAnalyticsDoc>) : null
          );

          const { session, daily } = applyEventToAggregates(evt, existingSession, dailyDoc);

          tx.set(eventRef, evt);
          tx.set(sessionRef, session);
          tx.set(dailyRef, daily);
        });
      }
      return { accepted: validated.length, ignored };
    } catch (err) {
      console.warn('[analyticsStore] Firestore write failed, falling back to local store:', (err as Error)?.message);
    }
  }

  // Local bounded persistence fallback
  ensureLocalLoaded();
  for (const evt of validated) {
    const existingSession = localSessions.get(evt.sessionId) || null;
    const dailyDoc = normalizeDailyDoc(evt.dateKey, localDaily.get(evt.dateKey));
    const { session, daily } = applyEventToAggregates(evt, existingSession, dailyDoc);
    localSessions.set(session.sessionId, session);
    localDaily.set(daily.dateKey, daily);
    localEvents.push(evt);
  }
  persistLocalState();

  return { accepted: validated.length, ignored };
}

function addDaysUtc(dateKey: string, delta: number): string {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return toUtcDateKey(d);
}

function diffDaysInclusive(startKey: string, endKey: string): number {
  const s = Date.parse(`${startKey}T00:00:00.000Z`);
  const e = Date.parse(`${endKey}T00:00:00.000Z`);
  return Math.max(1, Math.round((e - s) / (24 * 60 * 60 * 1000)) + 1);
}

function enumerateDateKeys(startKey: string, endKey: string): string[] {
  const keys: string[] = [];
  const total = Math.min(400, diffDaysInclusive(startKey, endKey));
  for (let i = 0; i < total; i++) {
    keys.push(addDaysUtc(startKey, i));
  }
  return keys;
}

export function resolveDateRange(
  range: AnalyticsRangePreset,
  customStart?: string,
  customEnd?: string,
  nowDate = new Date()
): {
  range: AnalyticsRangePreset;
  startDate: string;
  endDate: string;
  previousStartDate: string;
  previousEndDate: string;
  granularity: 'hour' | 'day' | 'week' | 'month';
} {
  const todayKey = toUtcDateKey(nowDate);
  let startDate = todayKey;
  let endDate = todayKey;
  let granularity: 'hour' | 'day' | 'week' | 'month' = 'day';

  const isValidKey = (v?: string): v is string => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

  if (range === 'today') {
    startDate = todayKey;
    endDate = todayKey;
    granularity = 'hour';
  } else if (range === '7d') {
    startDate = addDaysUtc(todayKey, -6);
    endDate = todayKey;
    granularity = 'day';
  } else if (range === '30d') {
    startDate = addDaysUtc(todayKey, -29);
    endDate = todayKey;
    granularity = 'day';
  } else if (range === '90d') {
    startDate = addDaysUtc(todayKey, -89);
    endDate = todayKey;
    granularity = 'week';
  } else if (range === '12m') {
    startDate = addDaysUtc(todayKey, -364);
    endDate = todayKey;
    granularity = 'month';
  } else if (range === 'custom' && isValidKey(customStart) && isValidKey(customEnd)) {
    startDate = customStart <= customEnd ? customStart : customEnd;
    endDate = customStart <= customEnd ? customEnd : customStart;
    const span = diffDaysInclusive(startDate, endDate);
    if (span === 1) granularity = 'hour';
    else if (span <= 45) granularity = 'day';
    else if (span <= 160) granularity = 'week';
    else granularity = 'month';
  } else {
    range = '30d';
    startDate = addDaysUtc(todayKey, -29);
    endDate = todayKey;
    granularity = 'day';
  }

  const spanDays = diffDaysInclusive(startDate, endDate);
  const previousEndDate = addDaysUtc(startDate, -1);
  const previousStartDate = addDaysUtc(previousEndDate, -(spanDays - 1));

  return { range, startDate, endDate, previousStartDate, previousEndDate, granularity };
}

function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function formatShortDate(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function formatMonthLabel(monthKey: string): string {
  const d = new Date(`${monthKey}-01T00:00:00.000Z`);
  return d.toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
}

function getIsoWeekStart(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  const day = d.getUTCDay(); // 0=Sun
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return toUtcDateKey(d);
}

/**
 * Pure helper: summarizes a list of DailyAnalyticsDoc objects across a period.
 * Uses hashed visitor IDs across days so multi-day unique counts are accurate.
 */
export function aggregateDailyDocs(docs: DailyAnalyticsDoc[]) {
  let totalVisitors = 0;
  let totalPageViews = 0;
  let totalSessions = 0;
  let totalDurationSec = 0;
  let durationSessions = 0;
  let sumDailyUnique = 0;
  let sumDailyReturning = 0;

  const uniqueVisitorSet = new Set<string>();
  const returningVisitorSet = new Set<string>();
  const pagesMap = new Map<string, PageAggregateEntry>();
  const sources: Record<TrafficSourceCategory, number> = {
    direct: 0,
    organic_search: 0,
    social_media: 0,
    referral: 0,
    campaign: 0,
    other: 0
  };
  const referrersMap = new Map<string, number>();
  const campaignsMap = new Map<string, number>();
  const countriesMap = new Map<string, number>();
  const regionsMap = new Map<string, number>();
  const devices: Record<DeviceCategory, number> = { desktop: 0, mobile: 0, tablet: 0 };
  const browsersMap = new Map<string, number>();
  const osMap = new Map<string, number>();

  for (const doc of docs) {
    totalVisitors += doc.totalVisitors || 0;
    totalPageViews += doc.totalPageViews || 0;
    totalSessions += doc.sessions || 0;
    totalDurationSec += doc.totalDurationSec || 0;
    durationSessions += doc.durationSessions || 0;
    sumDailyUnique += doc.uniqueVisitors || 0;
    sumDailyReturning += doc.returningVisitors || 0;

    for (const h of doc.visitorHashes || []) uniqueVisitorSet.add(h);
    for (const h of doc.returningVisitorHashes || []) returningVisitorSet.add(h);

    for (const entry of Object.values(doc.pages || {})) {
      const prev = pagesMap.get(entry.path);
      if (prev) prev.views += entry.views || 0;
      else pagesMap.set(entry.path, { ...entry });
    }

    for (const key of Object.keys(sources) as TrafficSourceCategory[]) {
      sources[key] += doc.sources?.[key] || 0;
    }

    for (const [k, v] of Object.entries(doc.referrerHosts || {})) {
      referrersMap.set(k, (referrersMap.get(k) || 0) + (v || 0));
    }
    for (const [k, v] of Object.entries(doc.utmCampaigns || {})) {
      campaignsMap.set(k, (campaignsMap.get(k) || 0) + (v || 0));
    }
    for (const [k, v] of Object.entries(doc.countries || {})) {
      countriesMap.set(k, (countriesMap.get(k) || 0) + (v || 0));
    }
    for (const [k, v] of Object.entries(doc.regions || {})) {
      regionsMap.set(k, (regionsMap.get(k) || 0) + (v || 0));
    }
    for (const key of Object.keys(devices) as DeviceCategory[]) {
      devices[key] += doc.devices?.[key] || 0;
    }
    for (const [k, v] of Object.entries(doc.browsers || {})) {
      browsersMap.set(k, (browsersMap.get(k) || 0) + (v || 0));
    }
    for (const [k, v] of Object.entries(doc.operatingSystems || {})) {
      osMap.set(k, (osMap.get(k) || 0) + (v || 0));
    }
  }

  // Prefer deduplicated cross-day hash count; fall back safely if doc hash cap was reached
  const uniqueVisitors =
    uniqueVisitorSet.size > 0 ? Math.max(uniqueVisitorSet.size, Math.min(sumDailyUnique, 0)) : sumDailyUnique;
  const returningVisitors =
    returningVisitorSet.size > 0 ? returningVisitorSet.size : sumDailyReturning;
  const avgSessionDurationSec =
    durationSessions > 0 ? Math.round(totalDurationSec / durationSessions) : 0;

  return {
    totalVisitors,
    uniqueVisitors,
    returningVisitors,
    totalPageViews,
    totalSessions,
    avgSessionDurationSec,
    pagesMap,
    sources,
    referrersMap,
    campaignsMap,
    countriesMap,
    regionsMap,
    devices,
    browsersMap,
    osMap
  };
}

async function loadDailyDocsForRange(
  startDate: string,
  endDate: string
): Promise<{ docs: DailyAnalyticsDoc[]; trackingStartDate: string | null; storageMode: 'firestore' | 'local' }> {
  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb
        .collection(ANALYTICS_COLLECTIONS.daily)
        .where('dateKey', '>=', startDate)
        .where('dateKey', '<=', endDate)
        .get();
      const earliestSnap = await adminDb
        .collection(ANALYTICS_COLLECTIONS.daily)
        .orderBy('dateKey', 'asc')
        .limit(1)
        .get();
      const trackingStartDate = earliestSnap.empty
        ? null
        : (earliestSnap.docs[0].data() as DailyAnalyticsDoc).dateKey || earliestSnap.docs[0].id;
      const docs = snap.docs.map((d) =>
        normalizeDailyDoc(d.id, d.data() as Partial<DailyAnalyticsDoc>)
      );
      return { docs, trackingStartDate, storageMode: 'firestore' };
    } catch (err) {
      console.warn('[analyticsStore] Firestore daily read failed, falling back to local store:', (err as Error)?.message);
    }
  }

  ensureLocalLoaded();
  const docs: DailyAnalyticsDoc[] = [];
  let earliest: string | null = null;
  for (const [key, doc] of localDaily.entries()) {
    if (!earliest || key < earliest) earliest = key;
    if (key >= startDate && key <= endDate) {
      docs.push(normalizeDailyDoc(key, doc));
    }
  }
  return { docs, trackingStartDate: earliest, storageMode: 'local' };
}

/**
 * Queries real-time active sessions within the given inactivity window (aggregated only).
 */
export async function queryRealtimeAnalytics(
  activeWindowMinutes = 5
): Promise<RealtimeAnalyticsResponse> {
  const safeWindow = Math.min(60, Math.max(1, Math.round(activeWindowMinutes || 5)));
  const cutoffIso = new Date(Date.now() - safeWindow * 60 * 1000).toISOString();

  let sessions: AnalyticsSessionRecord[] = [];

  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb
        .collection(ANALYTICS_COLLECTIONS.sessions)
        .where('lastActivityAt', '>=', cutoffIso)
        .limit(500)
        .get();
      sessions = snap.docs.map((d) => d.data() as AnalyticsSessionRecord);
    } catch (err) {
      console.warn('[analyticsStore] Firestore realtime read failed, using local fallback:', (err as Error)?.message);
      ensureLocalLoaded();
      sessions = Array.from(localSessions.values()).filter((s) => s.lastActivityAt >= cutoffIso);
    }
  } else {
    ensureLocalLoaded();
    sessions = Array.from(localSessions.values()).filter((s) => s.lastActivityAt >= cutoffIso);
  }

  const activeVisitorHashes = new Set<string>();
  const pagesMap = new Map<string, { path: string; pageName: string; activeSessions: number }>();
  const deviceCounts: Record<DeviceCategory, number> = { desktop: 0, mobile: 0, tablet: 0 };

  for (const s of sessions) {
    activeVisitorHashes.add(hashPseudonymousId(s.visitorId));
    const current = s.currentPath || s.entryPath || '/';
    const existingPage = pagesMap.get(current);
    if (existingPage) {
      existingPage.activeSessions += 1;
    } else {
      pagesMap.set(current, {
        path: current,
        pageName: s.currentPageName || classifyPageCategory(current).pageName,
        activeSessions: 1
      });
    }
    const dev: DeviceCategory =
      s.deviceType === 'mobile' || s.deviceType === 'tablet' ? s.deviceType : 'desktop';
    deviceCounts[dev] += 1;
  }

  const totalActive = sessions.length;
  const popularPages = Array.from(pagesMap.values())
    .sort((a, b) => b.activeSessions - a.activeSessions)
    .slice(0, 8);

  const devices = (['desktop', 'mobile', 'tablet'] as DeviceCategory[]).map((dt) => ({
    name: DEVICE_LABELS[dt],
    deviceType: dt,
    count: deviceCounts[dt],
    percentage: totalActive > 0 ? Number(((deviceCounts[dt] / totalActive) * 100).toFixed(1)) : 0
  }));

  return {
    activeWindowMinutes: safeWindow,
    activeVisitors: activeVisitorHashes.size,
    activeSessions: totalActive,
    popularPages,
    devices,
    generatedAt: new Date().toISOString()
  };
}

/**
 * Queries full admin analytics dashboard payload from pre-aggregated daily docs + active sessions.
 */
export async function queryAnalyticsDashboard(params: {
  range?: AnalyticsRangePreset;
  startDate?: string;
  endDate?: string;
  activeWindowMinutes?: number;
}): Promise<AnalyticsOverviewResponse> {
  const resolved = resolveDateRange(
    params.range || '30d',
    params.startDate,
    params.endDate
  );

  const [currentResult, previousResult, realtime] = await Promise.all([
    loadDailyDocsForRange(resolved.startDate, resolved.endDate),
    loadDailyDocsForRange(resolved.previousStartDate, resolved.previousEndDate),
    queryRealtimeAnalytics(params.activeWindowMinutes || 5)
  ]);

  const currentAgg = aggregateDailyDocs(currentResult.docs);
  const previousAgg = aggregateDailyDocs(previousResult.docs);
  const docsByKey = new Map(currentResult.docs.map((d) => [d.dateKey, d]));

  const hasHistoricalComparison =
    previousAgg.totalSessions > 0 || previousAgg.totalPageViews > 0;

  // Build time-series buckets strictly from recorded docs (zeros where no activity happened)
  const series: AnalyticsOverviewResponse['series'] = [];
  if (resolved.granularity === 'hour') {
    const dayDoc = docsByKey.get(resolved.startDate);
    for (let h = 0; h < 24; h++) {
      const hourKey = String(h).padStart(2, '0');
      const b = dayDoc?.hourly?.[hourKey];
      series.push({
        key: `${resolved.startDate}T${hourKey}`,
        label: `${hourKey}:00`,
        totalVisitors: b?.visitors || 0,
        uniqueVisitors: b?.uniqueVisitors || 0,
        returningVisitors: 0,
        sessions: b?.sessions || 0,
        pageViews: b?.pageViews || 0
      });
    }
  } else if (resolved.granularity === 'day') {
    for (const dateKey of enumerateDateKeys(resolved.startDate, resolved.endDate)) {
      const doc = docsByKey.get(dateKey);
      series.push({
        key: dateKey,
        label: formatShortDate(dateKey),
        totalVisitors: doc?.totalVisitors || 0,
        uniqueVisitors: doc?.uniqueVisitors || 0,
        returningVisitors: doc?.returningVisitors || 0,
        sessions: doc?.sessions || 0,
        pageViews: doc?.totalPageViews || 0
      });
    }
  } else if (resolved.granularity === 'week') {
    const buckets = new Map<string, { label: string; totalVisitors: number; uniqueSet: Set<string>; retSet: Set<string>; sessions: number; pageViews: number }>();
    for (const dateKey of enumerateDateKeys(resolved.startDate, resolved.endDate)) {
      const weekKey = getIsoWeekStart(dateKey);
      if (!buckets.has(weekKey)) {
        buckets.set(weekKey, {
          label: `Wk ${formatShortDate(weekKey)}`,
          totalVisitors: 0,
          uniqueSet: new Set(),
          retSet: new Set(),
          sessions: 0,
          pageViews: 0
        });
      }
      const doc = docsByKey.get(dateKey);
      if (doc) {
        const b = buckets.get(weekKey)!;
        b.totalVisitors += doc.totalVisitors || 0;
        b.sessions += doc.sessions || 0;
        b.pageViews += doc.totalPageViews || 0;
        for (const h of doc.visitorHashes || []) b.uniqueSet.add(h);
        for (const h of doc.returningVisitorHashes || []) b.retSet.add(h);
      }
    }
    for (const [key, b] of buckets.entries()) {
      series.push({
        key,
        label: b.label,
        totalVisitors: b.totalVisitors,
        uniqueVisitors: b.uniqueSet.size,
        returningVisitors: b.retSet.size,
        sessions: b.sessions,
        pageViews: b.pageViews
      });
    }
  } else {
    const buckets = new Map<string, { label: string; totalVisitors: number; uniqueSet: Set<string>; retSet: Set<string>; sessions: number; pageViews: number }>();
    for (const dateKey of enumerateDateKeys(resolved.startDate, resolved.endDate)) {
      const monthKey = dateKey.slice(0, 7);
      if (!buckets.has(monthKey)) {
        buckets.set(monthKey, {
          label: formatMonthLabel(monthKey),
          totalVisitors: 0,
          uniqueSet: new Set(),
          retSet: new Set(),
          sessions: 0,
          pageViews: 0
        });
      }
      const doc = docsByKey.get(dateKey);
      if (doc) {
        const b = buckets.get(monthKey)!;
        b.totalVisitors += doc.totalVisitors || 0;
        b.sessions += doc.sessions || 0;
        b.pageViews += doc.totalPageViews || 0;
        for (const h of doc.visitorHashes || []) b.uniqueSet.add(h);
        for (const h of doc.returningVisitorHashes || []) b.retSet.add(h);
      }
    }
    for (const [key, b] of buckets.entries()) {
      series.push({
        key,
        label: b.label,
        totalVisitors: b.totalVisitors,
        uniqueVisitors: b.uniqueSet.size,
        returningVisitors: b.retSet.size,
        sessions: b.sessions,
        pageViews: b.pageViews
      });
    }
  }

  const totalViews = currentAgg.totalPageViews;
  const topPages = Array.from(currentAgg.pagesMap.values())
    .sort((a, b) => b.views - a.views)
    .slice(0, 12)
    .map((p) => ({
      ...p,
      percentage: totalViews > 0 ? Number(((p.views / totalViews) * 100).toFixed(1)) : 0
    }));

  const totalSourceSessions = Object.values(currentAgg.sources).reduce((a, b) => a + b, 0);
  const trafficSources = (Object.keys(SOURCE_LABELS) as TrafficSourceCategory[]).map((source) => ({
    source,
    label: SOURCE_LABELS[source],
    sessions: currentAgg.sources[source] || 0,
    percentage:
      totalSourceSessions > 0
        ? Number(((currentAgg.sources[source] / totalSourceSessions) * 100).toFixed(1))
        : 0
  }));

  const topReferrers = Array.from(currentAgg.referrersMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([host, sessions]) => ({ host, sessions }));

  const topCampaigns = Array.from(currentAgg.campaignsMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([campaign, sessions]) => ({ campaign, sessions }));

  const reverseCountryCode = new Map<string, string>(
    Object.entries(COUNTRY_NAME_MAP).map(([code, name]) => [name, code])
  );

  const countryTotal = Array.from(currentAgg.countriesMap.values()).reduce((a, b) => a + b, 0);
  const countries = Array.from(currentAgg.countriesMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name, count]) => ({
      name,
      code: reverseCountryCode.get(name) || (name.length === 2 ? name.toUpperCase() : 'UN'),
      count,
      percentage: countryTotal > 0 ? Number(((count / countryTotal) * 100).toFixed(1)) : 0
    }));

  const regionTotal = Array.from(currentAgg.regionsMap.values()).reduce((a, b) => a + b, 0);
  const regions = Array.from(currentAgg.regionsMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([name, count]) => ({
      name,
      count,
      percentage: regionTotal > 0 ? Number(((count / regionTotal) * 100).toFixed(1)) : 0
    }));

  const deviceTotal =
    currentAgg.devices.desktop + currentAgg.devices.mobile + currentAgg.devices.tablet;
  const devices = (['desktop', 'mobile', 'tablet'] as DeviceCategory[]).map((dt) => ({
    name: DEVICE_LABELS[dt],
    deviceType: dt,
    count: currentAgg.devices[dt],
    percentage: deviceTotal > 0 ? Number(((currentAgg.devices[dt] / deviceTotal) * 100).toFixed(1)) : 0
  }));

  const browserTotal = Array.from(currentAgg.browsersMap.values()).reduce((a, b) => a + b, 0);
  const browsers = Array.from(currentAgg.browsersMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({
      name,
      count,
      percentage: browserTotal > 0 ? Number(((count / browserTotal) * 100).toFixed(1)) : 0
    }));

  const osTotal = Array.from(currentAgg.osMap.values()).reduce((a, b) => a + b, 0);
  const operatingSystems = Array.from(currentAgg.osMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, count]) => ({
      name,
      count,
      percentage: osTotal > 0 ? Number(((count / osTotal) * 100).toFixed(1)) : 0
    }));

  return {
    range: resolved.range,
    startDate: resolved.startDate,
    endDate: resolved.endDate,
    previousStartDate: resolved.previousStartDate,
    previousEndDate: resolved.previousEndDate,
    granularity: resolved.granularity,
    trackingStartDate: currentResult.trackingStartDate,
    storageMode: currentResult.storageMode,
    hasHistoricalComparison,
    overview: {
      totalVisitors: currentAgg.totalVisitors,
      uniqueVisitors: currentAgg.uniqueVisitors,
      returningVisitors: currentAgg.returningVisitors,
      totalPageViews: currentAgg.totalPageViews,
      activeSessions: realtime.activeSessions,
      totalSessions: currentAgg.totalSessions,
      avgSessionDurationSec: currentAgg.avgSessionDurationSec,
      changes: {
        totalVisitorsPct: hasHistoricalComparison
          ? pctChange(currentAgg.totalVisitors, previousAgg.totalVisitors)
          : null,
        uniqueVisitorsPct: hasHistoricalComparison
          ? pctChange(currentAgg.uniqueVisitors, previousAgg.uniqueVisitors)
          : null,
        returningVisitorsPct: hasHistoricalComparison
          ? pctChange(currentAgg.returningVisitors, previousAgg.returningVisitors)
          : null,
        totalPageViewsPct: hasHistoricalComparison
          ? pctChange(currentAgg.totalPageViews, previousAgg.totalPageViews)
          : null,
        totalSessionsPct: hasHistoricalComparison
          ? pctChange(currentAgg.totalSessions, previousAgg.totalSessions)
          : null,
        avgSessionDurationPct: hasHistoricalComparison
          ? pctChange(currentAgg.avgSessionDurationSec, previousAgg.avgSessionDurationSec)
          : null
      }
    },
    series,
    topPages,
    trafficSources,
    topReferrers,
    topCampaigns,
    audience: {
      countries,
      regions,
      devices,
      browsers,
      operatingSystems
    },
    realtime
  };
}

/**
 * Deletes raw events older than retentionDays (daily aggregates remain intact).
 */
export async function cleanupOldRawEvents(retentionDays = 90): Promise<{
  deletedEvents: number;
  cutoffDate: string;
  storageMode: 'firestore' | 'local';
}> {
  const safeDays = Math.min(365, Math.max(7, Math.round(retentionDays || 90)));
  const cutoffDate = toUtcDateKey(new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000));

  if (adminDb && isInitialized) {
    try {
      let deleted = 0;
      const maxBatches = 5;
      for (let i = 0; i < maxBatches; i++) {
        const snap = await adminDb
          .collection(ANALYTICS_COLLECTIONS.events)
          .where('dateKey', '<', cutoffDate)
          .limit(400)
          .get();
        if (snap.empty) break;
        const batch = adminDb.batch();
        snap.docs.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
        deleted += snap.size;
        if (snap.size < 400) break;
      }
      return { deletedEvents: deleted, cutoffDate, storageMode: 'firestore' };
    } catch (err) {
      console.warn('[analyticsStore] Firestore cleanup failed, using local store:', (err as Error)?.message);
    }
  }

  ensureLocalLoaded();
  const before = localEvents.length;
  localEvents = localEvents.filter((e) => e.dateKey >= cutoffDate);
  const deleted = before - localEvents.length;
  if (deleted > 0) persistLocalState();
  return { deletedEvents: deleted, cutoffDate, storageMode: 'local' };
}
