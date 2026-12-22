import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { adminDb, isInitialized } from './firebaseAdmin.ts';

export interface ServerAlertSubscriber {
  id: string;
  userId?: string;
  email: string;
  phone?: string;
  whatsappEnabled?: boolean;
  categories: string[];
  regions: string[];
  frequency: 'instant' | 'daily' | 'weekly';
  status: 'pending_verification' | 'active' | 'unsubscribed';
  active: boolean;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
  verificationTokenHash?: string | null;
  verificationTokenExpiresAt?: string | null;
  verificationSentAt?: string | null;
  verificationSendCount?: number;
  verificationWindowStartedAt?: string | null;
  verificationEmailStatus?: 'accepted' | 'failed' | 'unconfigured' | null;
  verificationEmailProvider?: string | null;
  verificationEmailMessageId?: string | null;
  verificationEmailAcceptedAt?: string | null;
  verificationEmailError?: string | null;
  source: string;
  consentGiven: boolean;
  consentTimestamp: string | null;
  unsubscribeToken: string;
  unsubscribeUrl?: string;
  lastAlertSentAt: string | null;
  lastAlertTitle: string | null;
  sentOpportunityIds: string[];
  alertsCount: number;
  unsubscribedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PersistenceResult {
  firestoreSynced: boolean;
  localSynced: boolean;
  durable: boolean;
  driver: string;
  error?: string;
}

export type VerificationDeliveryStatus = 'accepted' | 'failed' | 'unconfigured';

export class AlertHttpError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(status: number, message: string, code = 'alert_error', retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.code = code;
    if (retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = retryAfterSeconds;
    }
  }
}

const DEFAULT_CATEGORIES = ['Scholarships', 'Jobs', 'Internships', 'Grants', 'Training'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IS_VERCEL = Boolean(process.env.VERCEL);

export const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const VERIFICATION_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const VERIFICATION_RATE_WINDOW_MS = 60 * 60 * 1000; // 1 hour
export const VERIFICATION_MAX_SENDS_PER_WINDOW = 5;

export const VERIFICATION_MESSAGES = {
  sent: 'The verification email has been accepted for processing. Please check your inbox and spam folder to complete registration.',
  sendFailed: 'Your email registration is saved as unverified, but the verification email could not be sent. Please try again.',
  unconfigured: 'Your email registration is saved as unverified, but email verification delivery is not currently available. Please try again later.',
  verified: 'Your email address has been successfully verified.',
  expired: 'This verification link has expired. Request a new verification email.',
  alreadyVerified: 'This email address is already verified.',
  invalid: 'This verification link is invalid or has already been used. Request a new verification email.',
  rateLimited: 'Please wait a moment before requesting another verification email.'
} as const;

export interface VerificationEmailPayload {
  to: string;
  subject: string;
  verificationUrl: string;
  expiresAt: string;
  html: string;
  text: string;
}

const CATEGORY_ALIAS_GROUPS: Record<string, string[]> = {
  scholarships: ['scholarships', 'scholarship'],
  jobs: ['jobs', 'job'],
  internships: ['internships', 'internship', 'nss'],
  grants: ['grants', 'grants & funding', 'grant'],
  training: ['training', 'courses & training', 'courses', 'course', 'skills'],
  fellowships: ['fellowships', 'fellowship'],
  admissions: ['admissions', 'admissions & institutions', 'admission'],
  competitions: ['competitions', 'competition'],
  'government programmes': ['government programmes', 'government programs', 'government'],
  'graduate programmes': ['graduate programmes', 'graduate programs', 'graduate'],
  'study abroad': ['study abroad', 'abroad'],
  entrepreneurship: ['entrepreneurship', 'startup', 'startups']
};

function readAppletConfig(): { projectId: string; apiKey: string; databaseId: string } {
  let projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'opportunity-ghana';
  let apiKey = process.env.VITE_FIREBASE_API_KEY || '';
  let databaseId = process.env.FIREBASE_DATABASE_ID || '(default)';
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (cfg.projectId) projectId = cfg.projectId;
      if (cfg.apiKey && !apiKey) apiKey = cfg.apiKey;
      if (cfg.firestoreDatabaseId) databaseId = cfg.firestoreDatabaseId;
    }
  } catch {}
  return {
    projectId: (projectId || 'opportunity-ghana').trim(),
    apiKey: (apiKey || '').trim(),
    databaseId: (databaseId || '(default)').trim() || '(default)'
  };
}

export function normalizeAlertEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

export function isValidAlertEmail(email: string): boolean {
  const normalized = normalizeAlertEmail(email);
  return Boolean(normalized && normalized.length <= 254 && EMAIL_REGEX.test(normalized));
}

export function generateUnsubscribeToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function generateVerificationToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashVerificationToken(rawToken: string): string {
  return crypto.createHash('sha256').update((rawToken || '').trim()).digest('hex');
}

export function safeCompareHashes(hashA: string | null | undefined, hashB: string | null | undefined): boolean {
  if (!hashA || !hashB || typeof hashA !== 'string' || typeof hashB !== 'string') return false;
  const bufA = Buffer.from(hashA, 'utf8');
  const bufB = Buffer.from(hashB, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildCanonicalSubscriberId(email: string): string {
  const normalized = normalizeAlertEmail(email);
  const hash = crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 24);
  return `sub_${hash}`;
}

export function resolveAppBaseUrl(reqHeaderHost?: string, reqProto?: string): string {
  const configured = (process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const cleanHost = (reqHeaderHost || '').split(',')[0].trim();
  const cleanProto = (reqProto || '').split(',')[0].trim();
  if (cleanHost && !cleanHost.includes('0.0.0.0')) {
    const proto = cleanProto || (cleanHost.includes('localhost') || cleanHost.startsWith('127.') ? 'http' : 'https');
    return `${proto}://${cleanHost}`;
  }
  return 'https://www.opportunityghana.site';
}

export function buildUnsubscribeUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/alerts?action=unsubscribe&token=${encodeURIComponent(token)}`;
}

export function buildVerificationUrl(baseUrl: string, rawToken: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/alerts?action=verify&token=${encodeURIComponent(rawToken)}`;
}

export function buildPreferencesUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/alerts?token=${encodeURIComponent(token)}`;
}

export function buildApiUnsubscribeUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/api/alerts/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function toPublicSubscriberView(sub: ServerAlertSubscriber): Omit<
  ServerAlertSubscriber,
  | 'verificationTokenHash'
  | 'verificationSendCount'
  | 'verificationWindowStartedAt'
  | 'verificationEmailMessageId'
  | 'verificationEmailError'
  | 'unsubscribeToken'
  | 'unsubscribeUrl'
> {
  const {
    verificationTokenHash: _hash,
    verificationSendCount: _count,
    verificationWindowStartedAt: _window,
    verificationEmailMessageId: _msgId,
    verificationEmailError: _emailErr,
    unsubscribeToken: _unsub,
    unsubscribeUrl: _unsubUrl,
    ...safe
  } = sub;
  return safe;
}

export function toAdminSubscriberView(sub: ServerAlertSubscriber): Omit<
  ServerAlertSubscriber,
  'verificationTokenHash' | 'verificationSendCount' | 'verificationWindowStartedAt'
> {
  const {
    verificationTokenHash: _hash,
    verificationSendCount: _count,
    verificationWindowStartedAt: _window,
    ...safe
  } = sub;
  return safe;
}

export interface EmailSendResult {
  sent: boolean;
  deliveryStatus: VerificationDeliveryStatus;
  provider: string;
  messageId?: string;
  error?: string;
}

function getBrevoSenderConfig(): { apiKey: string; senderEmail: string; senderName: string } {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (
    process.env.BREVO_SENDER_EMAIL ||
    process.env.RESEND_FROM_EMAIL ||
    'alerts@opportunityghana.site'
  ).trim();
  const senderName = (process.env.BREVO_SENDER_NAME || 'Opportunity Ghana').trim();
  return { apiKey, senderEmail, senderName };
}

function sanitizeProviderError(raw: string, fallback: string): string {
  const clean = (raw || '').replace(/[\r\n]+/g, ' ').trim();
  if (!clean) return fallback;
  return clean.slice(0, 240);
}

export async function sendTransactionalEmailViaBrevo(input: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  headers?: Record<string, string>;
}): Promise<EmailSendResult> {
  const { apiKey, senderEmail, senderName } = getBrevoSenderConfig();
  if (!apiKey) {
    return {
      sent: false,
      deliveryStatus: 'unconfigured',
      provider: 'brevo',
      error: 'BREVO_API_KEY is not configured in server environment variables.'
    };
  }

  try {
    const bodyPayload: Record<string, unknown> = {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: input.to }],
      subject: input.subject,
      htmlContent: input.html,
      ...(input.text ? { textContent: input.text } : {}),
      ...(input.headers && Object.keys(input.headers).length > 0 ? { headers: input.headers } : {})
    };

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(10000)
    });

    const data: any = await resp.json().catch(() => null);
    if (!resp.ok) {
      const providerMsg = data?.message || data?.code || '';
      const error = sanitizeProviderError(
        providerMsg ? `Brevo HTTP ${resp.status}: ${providerMsg}` : '',
        `Brevo rejected email request (HTTP ${resp.status}).`
      );
      return { sent: false, deliveryStatus: 'failed', provider: 'brevo', error };
    }

    const messageId = typeof data?.messageId === 'string' && data.messageId.trim() ? data.messageId.trim() : undefined;
    if (!messageId) {
      return {
        sent: false,
        deliveryStatus: 'failed',
        provider: 'brevo',
        error: `Brevo returned HTTP ${resp.status} without a messageId confirmation.`
      };
    }

    return {
      sent: true,
      deliveryStatus: 'accepted',
      provider: 'brevo',
      messageId
    };
  } catch (err: any) {
    const errMsg =
      err?.name === 'AbortError' || err?.name === 'TimeoutError'
        ? 'Brevo API request timed out.'
        : sanitizeProviderError(err?.message || '', 'Failed to reach Brevo API.');
    return { sent: false, deliveryStatus: 'failed', provider: 'brevo', error: errMsg };
  }
}

export async function sendVerificationEmail(
  toEmail: string,
  rawToken: string,
  expiresAt: string,
  options: { baseUrl?: string; verificationTransport?: (payload: VerificationEmailPayload) => Promise<void> } = {}
): Promise<EmailSendResult> {
  const baseUrl = (options.baseUrl || resolveAppBaseUrl()).replace(/\/+$/, '');
  const verificationUrl = buildVerificationUrl(baseUrl, rawToken);
  const safeUrl = escapeHtml(verificationUrl);
  const expiresDisplay = new Date(expiresAt).toUTCString();
  const payload: VerificationEmailPayload = {
    to: toEmail,
    subject: 'Verify your email address — Opportunity Ghana Alerts',
    verificationUrl,
    expiresAt,
    text:
      `Please verify your email address to activate your Opportunity Ghana opportunity alerts.\n\n` +
      `Click or copy this secure link (expires ${expiresDisplay}):\n${verificationUrl}\n\n` +
      `If you did not request this, you can safely ignore this email and no alerts will be sent.`,
    html:
      `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;color:#0f172a;line-height:1.6;">` +
      `<h2 style="color:#006B3F;margin-bottom:12px;">Confirm your email address</h2>` +
      `<p>You requested Opportunity Ghana email alerts for <strong>${escapeHtml(toEmail)}</strong>.</p>` +
      `<p>Click the button below to verify your email address and activate your subscription. This link expires in 24 hours and can only be used once.</p>` +
      `<p style="margin:24px 0;"><a href="${safeUrl}" style="background:#006B3F;color:#ffffff;padding:12px 24px;border-radius:10px;text-decoration:none;font-weight:700;display:inline-block;">Verify Email Address</a></p>` +
      `<p style="font-size:12px;color:#475569;">If the button doesn't work, copy and paste this link into your browser:<br /><a href="${safeUrl}" style="color:#006B3F;word-break:break-all;">${safeUrl}</a></p>` +
      `<p style="font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:12px;margin-top:24px;">If you did not request this subscription, please ignore this email. Your address will remain inactive and will not receive any alerts.</p>` +
      `</div>`
  };

  if (options.verificationTransport) {
    try {
      await options.verificationTransport(payload);
      return { sent: true, deliveryStatus: 'accepted', provider: 'custom-transport' };
    } catch (err: any) {
      return {
        sent: false,
        deliveryStatus: 'failed',
        provider: 'custom-transport',
        error: sanitizeProviderError(err?.message || '', 'Custom verification transport failed.')
      };
    }
  }

  // Primary: Brevo Transactional Email API when BREVO_API_KEY is configured
  if ((process.env.BREVO_API_KEY || '').trim()) {
    return sendTransactionalEmailViaBrevo({
      to: toEmail,
      subject: payload.subject,
      html: payload.html,
      text: payload.text
    });
  }

  // Fallback: existing Resend integration when RESEND_API_KEY is configured
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendApiKey) {
    try {
      const fromEmail = (process.env.RESEND_FROM_EMAIL || 'alerts@opportunityghana.site').trim();
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: `Opportunity Ghana <${fromEmail}>`,
          to: [toEmail],
          subject: payload.subject,
          html: payload.html,
          text: payload.text
        }),
        signal: AbortSignal.timeout(10000)
      });
      const data: any = await resp.json().catch(() => null);
      if (!resp.ok) {
        const providerMsg = data?.message || data?.error || '';
        return {
          sent: false,
          deliveryStatus: 'failed',
          provider: 'resend',
          error: sanitizeProviderError(
            providerMsg ? `Resend HTTP ${resp.status}: ${providerMsg}` : '',
            `Resend returned HTTP ${resp.status}`
          )
        };
      }
      const messageId = typeof data?.id === 'string' && data.id.trim() ? data.id.trim() : undefined;
      return { sent: true, deliveryStatus: 'accepted', provider: 'resend', messageId };
    } catch (err: any) {
      return {
        sent: false,
        deliveryStatus: 'failed',
        provider: 'resend',
        error: sanitizeProviderError(err?.message || '', 'Failed to reach Resend API.')
      };
    }
  }

  return {
    sent: false,
    deliveryStatus: 'unconfigured',
    provider: 'unconfigured',
    error: 'No email delivery provider is configured (missing BREVO_API_KEY or RESEND_API_KEY).'
  };
}

export function maskEmailAddress(email: string): string {
  const normalized = normalizeAlertEmail(email);
  const [local, domain] = normalized.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}@${domain}`;
}

export function normalizeCategories(categories: unknown, fallback: string[] = DEFAULT_CATEGORIES): string[] {
  if (!Array.isArray(categories)) return [...fallback];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of categories) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 64);
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      clean.push(trimmed);
    }
    if (clean.length >= 20) break;
  }
  return clean;
}

export function normalizeRegions(regions: unknown, fallback: string[] = ['All Ghana']): string[] {
  if (!Array.isArray(regions)) return [...fallback];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of regions) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, 64);
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      clean.push(trimmed);
    }
    if (clean.length >= 20) break;
  }
  return clean.length > 0 ? clean : [...fallback];
}

export function normalizeFrequency(freq: unknown, fallback: 'instant' | 'daily' | 'weekly' = 'daily'): 'instant' | 'daily' | 'weekly' {
  const val = typeof freq === 'string' ? freq.trim().toLowerCase() : '';
  if (val === 'instant' || val === 'daily' || val === 'weekly') return val;
  return fallback;
}

export function categoryMatchesFilter(subscriberCategories: unknown, filterCategory: string): boolean {
  if (!filterCategory || filterCategory.toLowerCase() === 'all') return true;
  if (!Array.isArray(subscriberCategories) || subscriberCategories.length === 0) return false;
  const target = filterCategory.trim().toLowerCase();
  const groupKeys = Object.values(CATEGORY_ALIAS_GROUPS).find((aliases) => aliases.includes(target)) || [target];

  return subscriberCategories.some((c) => {
    if (typeof c !== 'string') return false;
    const lower = c.trim().toLowerCase();
    if (lower === target || groupKeys.includes(lower)) return true;
    const subGroup = Object.values(CATEGORY_ALIAS_GROUPS).find((aliases) => aliases.includes(lower));
    return Boolean(subGroup && subGroup.some((alias) => groupKeys.includes(alias)));
  });
}

export function isSubscriberVerified(sub: Partial<ServerAlertSubscriber> | null | undefined): boolean {
  if (!sub) return false;
  if (sub.status === 'pending_verification') return false;
  // Explicit false means unverified; undefined preserves existing legacy active subscribers without destructive migration
  return sub.emailVerified !== false;
}

export function isSubscriberActive(sub: Partial<ServerAlertSubscriber> | null | undefined): boolean {
  if (!sub) return false;
  if (!isSubscriberVerified(sub)) return false;
  return sub.status === 'active' && sub.active === true && sub.consentGiven !== false && !sub.unsubscribedAt;
}

export function sanitizeSubscriberForPersistence(raw: any, baseUrl = 'https://www.opportunityghana.site'): ServerAlertSubscriber {
  const now = new Date().toISOString();
  const normalizedEmail = normalizeAlertEmail(raw.email || '');
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : buildCanonicalSubscriberId(normalizedEmail);
  const token =
    typeof raw.unsubscribeToken === 'string' && raw.unsubscribeToken.trim().length >= 16
      ? raw.unsubscribeToken.trim()
      : generateUnsubscribeToken();

  let status: 'pending_verification' | 'active' | 'unsubscribed';
  if (raw.status === 'pending_verification') {
    status = 'pending_verification';
  } else if (raw.status === 'unsubscribed' || raw.active === false || Boolean(raw.unsubscribedAt)) {
    status = 'unsubscribed';
  } else if (raw.emailVerified === false) {
    status = 'pending_verification';
  } else {
    status = 'active';
  }
  const active = status === 'active';

  const record: ServerAlertSubscriber = {
    id,
    ...(raw.userId ? { userId: String(raw.userId) } : {}),
    email: normalizedEmail,
    phone: typeof raw.phone === 'string' ? raw.phone.trim().slice(0, 32) : '',
    whatsappEnabled: Boolean(raw.whatsappEnabled),
    categories: normalizeCategories(raw.categories, DEFAULT_CATEGORIES),
    regions: normalizeRegions(raw.regions, ['All Ghana']),
    frequency: normalizeFrequency(raw.frequency, 'daily'),
    status,
    active,
    ...(typeof raw.emailVerified === 'boolean' ? { emailVerified: raw.emailVerified } : {}),
    ...(raw.emailVerifiedAt !== undefined ? { emailVerifiedAt: raw.emailVerifiedAt } : {}),
    ...(raw.verificationTokenHash !== undefined ? { verificationTokenHash: raw.verificationTokenHash } : {}),
    ...(raw.verificationTokenExpiresAt !== undefined ? { verificationTokenExpiresAt: raw.verificationTokenExpiresAt } : {}),
    ...(raw.verificationSentAt !== undefined ? { verificationSentAt: raw.verificationSentAt } : {}),
    ...(typeof raw.verificationSendCount === 'number' ? { verificationSendCount: raw.verificationSendCount } : {}),
    ...(raw.verificationWindowStartedAt !== undefined ? { verificationWindowStartedAt: raw.verificationWindowStartedAt } : {}),
    ...(raw.verificationEmailStatus !== undefined ? { verificationEmailStatus: raw.verificationEmailStatus } : {}),
    ...(raw.verificationEmailProvider !== undefined ? { verificationEmailProvider: raw.verificationEmailProvider } : {}),
    ...(raw.verificationEmailMessageId !== undefined ? { verificationEmailMessageId: raw.verificationEmailMessageId } : {}),
    ...(raw.verificationEmailAcceptedAt !== undefined ? { verificationEmailAcceptedAt: raw.verificationEmailAcceptedAt } : {}),
    ...(raw.verificationEmailError !== undefined ? { verificationEmailError: raw.verificationEmailError } : {}),
    source: typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim().slice(0, 120) : 'Email Alerts Page',
    consentGiven: raw.consentGiven !== undefined ? Boolean(raw.consentGiven) : true,
    consentTimestamp: raw.consentTimestamp !== undefined ? raw.consentTimestamp : (raw.createdAt || now),
    unsubscribeToken: token,
    unsubscribeUrl: buildUnsubscribeUrl(baseUrl, token),
    lastAlertSentAt: raw.lastAlertSentAt || null,
    lastAlertTitle: raw.lastAlertTitle || null,
    sentOpportunityIds: Array.isArray(raw.sentOpportunityIds)
      ? Array.from(
          new Set<string>(raw.sentOpportunityIds.filter((x: unknown): x is string => typeof x === 'string' && x.trim().length > 0))
        ).slice(-200)
      : [],
    alertsCount: typeof raw.alertsCount === 'number' && Number.isFinite(raw.alertsCount) ? raw.alertsCount : 0,
    unsubscribedAt: status === 'unsubscribed' ? (raw.unsubscribedAt || now) : null,
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now
  };
  return record;
}

// =========================================================================
// FIRESTORE REST SERIALIZATION HELPERS (Fallback when Admin SDK uncredentialed)
// =========================================================================
function toFirestoreValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((v) => v !== undefined).map((v) => toFirestoreValue(v))
      }
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const vals = val.arrayValue?.values;
    return Array.isArray(vals) ? vals.map((item: any) => fromFirestoreValue(item)) : [];
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function fromFirestoreDocument(docJson: any): Record<string, any> | null {
  if (!docJson || !docJson.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(docJson.fields)) {
    out[k] = fromFirestoreValue(v);
  }
  if (!out.id && typeof docJson.name === 'string') {
    const parts = docJson.name.split('/');
    out.id = parts[parts.length - 1];
  }
  return out;
}

function toFirestoreDocumentFields(record: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

function getFirestoreBaseRestUrl(): string {
  const { projectId, databaseId } = readAppletConfig();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
}

export class AlertsStore {
  private filePath: string;
  private subscribersByEmail = new Map<string, ServerAlertSubscriber>();

  constructor(filePath = path.resolve(process.cwd(), 'data', 'alert_subscribers.json')) {
    this.filePath = filePath;
    this.loadFromDisk();
  }

  getMap(): Map<string, ServerAlertSubscriber> {
    return this.subscribersByEmail;
  }

  getAllCached(): ServerAlertSubscriber[] {
    return Array.from(this.subscribersByEmail.values());
  }

  loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item && item.email) {
            const sanitized = sanitizeSubscriberForPersistence(item);
            this.subscribersByEmail.set(sanitized.email, sanitized);
          }
        }
      }
    } catch (err: any) {
      console.warn('[AlertsStore] Error loading alert subscribers from disk:', err?.message || err);
    }
  }

  persistToDisk(): boolean {
    if (IS_VERCEL) {
      return false;
    }
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const list = Array.from(this.subscribersByEmail.values());
      fs.writeFileSync(this.filePath, JSON.stringify(list, null, 2), 'utf8');
      return true;
    } catch (err: any) {
      console.warn('[AlertsStore] Error persisting alert subscribers to disk:', err?.message || err);
      return false;
    }
  }

  private mergeIntoCache(incomingRaw: any, baseUrl?: string): ServerAlertSubscriber {
    const incoming = sanitizeSubscriberForPersistence(incomingRaw, baseUrl);
    const existing = this.subscribersByEmail.get(incoming.email);
    if (!existing) {
      this.subscribersByEmail.set(incoming.email, incoming);
      return incoming;
    }

    const existingTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
    const incomingTs = new Date(incoming.updatedAt || incoming.createdAt || 0).getTime();
    const newer = incomingTs >= existingTs ? incoming : existing;
    const older = incomingTs >= existingTs ? existing : incoming;

    const mergedIds = Array.from(
      new Set([...(older.sentOpportunityIds || []), ...(newer.sentOpportunityIds || [])])
    ).slice(-200);

    const merged: ServerAlertSubscriber = {
      ...older,
      ...newer,
      id: incoming.id || existing.id,
      unsubscribeToken: newer.unsubscribeToken || older.unsubscribeToken || generateUnsubscribeToken(),
      sentOpportunityIds: mergedIds,
      createdAt:
        new Date(older.createdAt || Date.now()).getTime() <= new Date(newer.createdAt || Date.now()).getTime()
          ? older.createdAt
          : newer.createdAt
    };
    this.subscribersByEmail.set(merged.email, merged);
    return merged;
  }

  async writeToFirestore(record: ServerAlertSubscriber, authToken?: string): Promise<{ ok: boolean; driver: string; error?: string }> {
    // 1. Firebase Admin SDK (credentialed)
    if (adminDb && isInitialized) {
      try {
        await adminDb.collection('alerts').doc(record.id).set(record, { merge: true });
        return { ok: true, driver: 'admin-sdk' };
      } catch (err: any) {
        console.warn('[AlertsStore] Firestore Admin SDK write failed:', err?.message || err);
        return { ok: false, driver: 'admin-sdk', error: err?.message || 'Admin SDK write failed' };
      }
    }

    // 2. Firestore REST API using caller's Firebase ID Token (when signed in / Admin)
    const restBase = getFirestoreBaseRestUrl();
    const { apiKey } = readAppletConfig();
    if (authToken && authToken !== 'admin-bypass' && authToken !== 'demo-admin-token') {
      try {
        const patchResp = await fetch(`${restBase}/alerts/${encodeURIComponent(record.id)}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ fields: toFirestoreDocumentFields(record) }),
          signal: AbortSignal.timeout(8000)
        });
        if (patchResp.ok) {
          return { ok: true, driver: 'firestore-rest-auth' };
        }
        const errText = await patchResp.text().catch(() => '');
        let summary = errText.replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
        try {
          const parsed = JSON.parse(errText);
          if (parsed?.error?.message) {
            summary = `${parsed.error.status ? `${parsed.error.status}: ` : ''}${parsed.error.message}`;
          }
        } catch {}
        console.warn('[AlertsStore] Firestore REST auth write status:', patchResp.status, summary);
      } catch (err: any) {
        console.warn('[AlertsStore] Firestore REST auth write error:', err?.message || err);
      }
    }

    // 3. Public Firestore REST Create (only works when creating a new doc and rules permit guest create)
    if (apiKey) {
      try {
        const createResp = await fetch(
          `${restBase}/alerts?documentId=${encodeURIComponent(record.id)}&key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fields: toFirestoreDocumentFields(record) }),
            signal: AbortSignal.timeout(6000)
          }
        );
        if (createResp.ok) {
          return { ok: true, driver: 'firestore-rest-public-create' };
        }
      } catch {}
    }

    return { ok: false, driver: 'none', error: 'Firestore server credentials unavailable' };
  }

  async deleteFromFirestore(id: string, authToken?: string): Promise<boolean> {
    if (adminDb && isInitialized) {
      try {
        await adminDb.collection('alerts').doc(id).delete();
        return true;
      } catch (err: any) {
        console.warn('[AlertsStore] Firestore Admin delete error:', err?.message || err);
      }
    }

    if (authToken && authToken !== 'admin-bypass' && authToken !== 'demo-admin-token') {
      try {
        const resp = await fetch(`${getFirestoreBaseRestUrl()}/alerts/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
          signal: AbortSignal.timeout(8000)
        });
        if (resp.ok || resp.status === 404) return true;
      } catch {}
    }
    return false;
  }

  async hydrateFromFirestore(authToken?: string, baseUrl?: string): Promise<{ synced: boolean; count: number }> {
    // 1. Admin SDK
    if (adminDb && isInitialized) {
      try {
        const snap = await adminDb.collection('alerts').get();
        const docsByEmail = new Map<string, any>();
        snap.docs.forEach((d: any) => {
          const data = { id: d.id, ...d.data() };
          if (!data.email) return;
          const key = normalizeAlertEmail(data.email);
          const prev = docsByEmail.get(key);
          if (!prev) {
            docsByEmail.set(key, data);
          } else {
            const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
            const curTs = new Date(data.updatedAt || data.createdAt || 0).getTime();
            docsByEmail.set(key, curTs >= prevTs ? { ...prev, ...data } : { ...data, ...prev });
          }
        });

        for (const docData of docsByEmail.values()) {
          const hadToken = Boolean(docData.unsubscribeToken);
          const merged = this.mergeIntoCache(docData, baseUrl);
          if (!hadToken) {
            adminDb.collection('alerts').doc(merged.id).set({ unsubscribeToken: merged.unsubscribeToken, unsubscribeUrl: merged.unsubscribeUrl }, { merge: true }).catch(() => {});
          }
        }
        this.persistToDisk();
        return { synced: true, count: docsByEmail.size };
      } catch (err: any) {
        console.warn('[AlertsStore] Firestore Admin hydrate error:', err?.message || err);
      }
    }

    // 2. REST API with admin/user token
    if (authToken && authToken !== 'admin-bypass' && authToken !== 'demo-admin-token') {
      try {
        const docs: any[] = [];
        let pageToken = '';
        let safety = 0;
        do {
          const qs = new URLSearchParams({ pageSize: '300' });
          if (pageToken) qs.set('pageToken', pageToken);
          const resp = await fetch(`${getFirestoreBaseRestUrl()}/alerts?${qs.toString()}`, {
            headers: { Authorization: `Bearer ${authToken}` },
            signal: AbortSignal.timeout(8000)
          });
          if (!resp.ok) break;
          const json = (await resp.json()) as any;
          if (Array.isArray(json.documents)) {
            for (const rawDoc of json.documents) {
              const parsed = fromFirestoreDocument(rawDoc);
              if (parsed && parsed.email) docs.push(parsed);
            }
          }
          pageToken = json.nextPageToken || '';
          safety++;
        } while (pageToken && safety < 10);

        if (docs.length > 0) {
          for (const docData of docs) {
            this.mergeIntoCache(docData, baseUrl);
          }
          this.persistToDisk();
          return { synced: true, count: docs.length };
        }
        return { synced: true, count: 0 };
      } catch (err: any) {
        console.warn('[AlertsStore] Firestore REST hydrate notice:', err?.message || err);
      }
    }

    return { synced: false, count: 0 };
  }

  async findByEmail(email: string, authToken?: string, baseUrl?: string): Promise<ServerAlertSubscriber | null> {
    const normalized = normalizeAlertEmail(email);
    if (!normalized) return null;

    if (adminDb && isInitialized) {
      try {
        const snap = await adminDb.collection('alerts').where('email', '==', normalized).get();
        if (!snap.empty) {
          let chosen: any = null;
          snap.docs.forEach((d: any) => {
            const data = { id: d.id, ...d.data() };
            if (!chosen) chosen = data;
            else {
              const prevTs = new Date(chosen.updatedAt || chosen.createdAt || 0).getTime();
              const curTs = new Date(data.updatedAt || data.createdAt || 0).getTime();
              if (curTs >= prevTs) chosen = { ...chosen, ...data };
            }
          });
          if (chosen) {
            const merged = this.mergeIntoCache(chosen, baseUrl);
            return merged;
          }
        }
      } catch (err: any) {
        console.warn('[AlertsStore] Firestore findByEmail notice:', err?.message || err);
      }
    } else if (authToken && authToken !== 'admin-bypass' && authToken !== 'demo-admin-token') {
      try {
        const { projectId, databaseId } = readAppletConfig();
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'alerts' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'email' },
                  op: 'EQUAL',
                  value: { stringValue: normalized }
                }
              },
              limit: 5
            }
          }),
          signal: AbortSignal.timeout(6000)
        });
        if (resp.ok) {
          const rows = (await resp.json()) as any[];
          for (const row of rows) {
            const parsed = fromFirestoreDocument(row?.document);
            if (parsed && parsed.email) {
              return this.mergeIntoCache(parsed, baseUrl);
            }
          }
        }
      } catch {}
    }

    return this.subscribersByEmail.get(normalized) || null;
  }

  async findByToken(token: string, authToken?: string, baseUrl?: string): Promise<ServerAlertSubscriber | null> {
    const cleanToken = (token || '').trim();
    if (!cleanToken || cleanToken.length < 16) return null;

    if (adminDb && isInitialized) {
      try {
        const snap = await adminDb.collection('alerts').where('unsubscribeToken', '==', cleanToken).limit(1).get();
        if (!snap.empty) {
          const d = snap.docs[0];
          return this.mergeIntoCache({ id: d.id, ...d.data() }, baseUrl);
        }
      } catch (err: any) {
        console.warn('[AlertsStore] Firestore findByToken notice:', err?.message || err);
      }
    } else if (authToken && authToken !== 'admin-bypass' && authToken !== 'demo-admin-token') {
      try {
        const { projectId, databaseId } = readAppletConfig();
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'alerts' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'unsubscribeToken' },
                  op: 'EQUAL',
                  value: { stringValue: cleanToken }
                }
              },
              limit: 1
            }
          }),
          signal: AbortSignal.timeout(6000)
        });
        if (resp.ok) {
          const rows = (await resp.json()) as any[];
          for (const row of rows) {
            const parsed = fromFirestoreDocument(row?.document);
            if (parsed && parsed.email) {
              return this.mergeIntoCache(parsed, baseUrl);
            }
          }
        }
      } catch {}
    }

    for (const sub of this.subscribersByEmail.values()) {
      if (sub.unsubscribeToken === cleanToken) {
        return sub;
      }
    }
    return null;
  }

  async findByVerificationToken(
    rawToken: string,
    authToken?: string,
    baseUrl?: string
  ): Promise<ServerAlertSubscriber | null> {
    const cleanToken = (rawToken || '').trim();
    if (!cleanToken || cleanToken.length < 32) return null;
    const tokenHash = hashVerificationToken(cleanToken);

    if (adminDb && isInitialized) {
      try {
        const snap = await adminDb
          .collection('alerts')
          .where('verificationTokenHash', '==', tokenHash)
          .limit(1)
          .get();
        if (!snap.empty) {
          const d = snap.docs[0];
          const candidate = this.mergeIntoCache({ id: d.id, ...d.data() }, baseUrl);
          if (safeCompareHashes(candidate.verificationTokenHash, tokenHash)) {
            return candidate;
          }
        }
      } catch (err: any) {
        console.warn('[AlertsStore] Firestore findByVerificationToken notice:', err?.message || err);
      }
    } else if (authToken && authToken !== 'admin-bypass' && authToken !== 'demo-admin-token') {
      try {
        const { projectId, databaseId } = readAppletConfig();
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'alerts' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'verificationTokenHash' },
                  op: 'EQUAL',
                  value: { stringValue: tokenHash }
                }
              },
              limit: 1
            }
          }),
          signal: AbortSignal.timeout(6000)
        });
        if (resp.ok) {
          const rows = (await resp.json()) as any[];
          for (const row of rows) {
            const parsed = fromFirestoreDocument(row?.document);
            if (parsed && parsed.email) {
              const candidate = this.mergeIntoCache(parsed, baseUrl);
              if (safeCompareHashes(candidate.verificationTokenHash, tokenHash)) {
                return candidate;
              }
            }
          }
        }
      } catch {}
    }

    for (const sub of this.subscribersByEmail.values()) {
      if (safeCompareHashes(sub.verificationTokenHash, tokenHash)) {
        return sub;
      }
    }
    return null;
  }

  private checkAndBumpVerificationRateLimit(existing: ServerAlertSubscriber | null, nowMs: number): {
    sendCount: number;
    windowStartedAt: string;
  } {
    const prevSentMs = existing?.verificationSentAt ? new Date(existing.verificationSentAt).getTime() : 0;
    if (prevSentMs && nowMs - prevSentMs < VERIFICATION_RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((VERIFICATION_RESEND_COOLDOWN_MS - (nowMs - prevSentMs)) / 1000)
      );
      throw new AlertHttpError(
        429,
        `Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'} before requesting another verification email.`,
        'rate_limited',
        retryAfterSeconds
      );
    }

    const windowStartMs = existing?.verificationWindowStartedAt
      ? new Date(existing.verificationWindowStartedAt).getTime()
      : 0;
    const withinWindow = windowStartMs > 0 && nowMs - windowStartMs < VERIFICATION_RATE_WINDOW_MS;
    const currentCount = withinWindow ? existing?.verificationSendCount || 0 : 0;

    if (currentCount >= VERIFICATION_MAX_SENDS_PER_WINDOW) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((VERIFICATION_RATE_WINDOW_MS - (nowMs - windowStartMs)) / 1000)
      );
      const minsLeft = Math.max(1, Math.ceil(retryAfterSeconds / 60));
      throw new AlertHttpError(
        429,
        `Too many verification emails requested. Please wait ${minsLeft} minute${minsLeft === 1 ? '' : 's'} before trying again.`,
        'rate_limited',
        retryAfterSeconds
      );
    }

    return {
      sendCount: currentCount + 1,
      windowStartedAt: withinWindow && existing?.verificationWindowStartedAt
        ? existing.verificationWindowStartedAt
        : new Date(nowMs).toISOString()
    };
  }

  async findByIdOrEmail(idOrEmail: string, authToken?: string, baseUrl?: string): Promise<ServerAlertSubscriber | null> {
    const clean = (idOrEmail || '').trim();
    if (!clean) return null;

    for (const sub of this.subscribersByEmail.values()) {
      if (sub.id === clean || sub.email === clean.toLowerCase()) {
        return sub;
      }
    }

    if (adminDb && isInitialized) {
      try {
        const docSnap = await adminDb.collection('alerts').doc(clean).get();
        if (docSnap.exists) {
          return this.mergeIntoCache({ id: docSnap.id, ...docSnap.data() }, baseUrl);
        }
      } catch {}
    }

    if (clean.includes('@')) {
      return this.findByEmail(clean, authToken, baseUrl);
    }

    await this.hydrateFromFirestore(authToken, baseUrl);
    for (const sub of this.subscribersByEmail.values()) {
      if (sub.id === clean || sub.email === clean.toLowerCase()) {
        return sub;
      }
    }
    return null;
  }

  async subscribeOrUpdate(
    input: {
      email: string;
      phone?: string;
      whatsappEnabled?: boolean;
      categories?: string[];
      regions?: string[];
      frequency?: string;
      source?: string;
      userId?: string;
      consentGiven?: boolean;
      mode?: 'subscribe' | 'preferences_only';
      reactivate?: boolean;
    },
    options: {
      authToken?: string;
      baseUrl?: string;
      verificationTransport?: (payload: VerificationEmailPayload) => Promise<void>;
    } = {}
  ): Promise<{
    subscriber: ServerAlertSubscriber;
    alreadySubscribed: boolean;
    alreadyVerified: boolean;
    verificationRequired: boolean;
    emailSent: boolean;
    deliveryStatus?: VerificationDeliveryStatus;
    emailProvider?: string;
    emailError?: string;
    retryAfterSeconds?: number;
    reactivated: boolean;
    isNew: boolean;
    preferencesOnly: boolean;
    message: string;
    persistence: PersistenceResult;
  }> {
    const { authToken, baseUrl = 'https://www.opportunityghana.site', verificationTransport } = options;

    if (!input.email || typeof input.email !== 'string') {
      throw new AlertHttpError(400, 'A valid email address is required.', 'invalid_email');
    }

    const normalized = normalizeAlertEmail(input.email);
    if (!isValidAlertEmail(normalized)) {
      throw new AlertHttpError(400, 'Please enter a valid email address (e.g. name@domain.com).', 'invalid_email');
    }

    const mode = input.mode === 'preferences_only' ? 'preferences_only' : 'subscribe';
    if (mode === 'subscribe' && input.consentGiven !== true) {
      throw new AlertHttpError(
        400,
        'Please confirm your consent to receive Opportunity Ghana email alerts.',
        'consent_required'
      );
    }

    if (Array.isArray(input.categories) && input.categories.length === 0) {
      throw new AlertHttpError(
        400,
        'Please select at least one opportunity category to receive relevant updates.',
        'categories_required'
      );
    }

    const existing = await this.findByEmail(normalized, authToken, baseUrl);
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();

    const finalCategories =
      Array.isArray(input.categories) && input.categories.length > 0
        ? normalizeCategories(input.categories)
        : existing?.categories?.length
          ? existing.categories
          : [...DEFAULT_CATEGORIES];

    if (finalCategories.length === 0) {
      throw new AlertHttpError(400, 'Please select at least one valid opportunity category.', 'categories_required');
    }

    const finalRegions =
      Array.isArray(input.regions) && input.regions.length > 0
        ? normalizeRegions(input.regions)
        : existing?.regions?.length
          ? existing.regions
          : ['All Ghana'];

    const finalFrequency = normalizeFrequency(input.frequency, existing?.frequency || 'daily');
    const finalSource =
      typeof input.source === 'string' && input.source.trim()
        ? input.source.trim().slice(0, 120)
        : existing?.source || 'Homepage Daily Alerts';

    let subscriberRecord: ServerAlertSubscriber;
    let wasReactivated = false;
    let alreadySubscribed = false;
    let alreadyVerified = false;
    let verificationRequired = false;
    let stayedUnsubscribed = false;
    let rawVerificationToken: string | null = null;
    let verificationExpiresAt: string | null = null;
    let pendingRateState: { sendCount: number; windowStartedAt: string } | null = null;

    if (existing) {
      const wasActive = isSubscriberActive(existing);
      const token = existing.unsubscribeToken || generateUnsubscribeToken();

      if (wasActive && isSubscriberVerified(existing)) {
        // Prevent duplicate active registrations; preserve existing verified active state
        alreadySubscribed = true;
        alreadyVerified = true;
        subscriberRecord = {
          ...existing,
          email: normalized,
          userId: input.userId || existing.userId,
          phone: input.phone !== undefined ? String(input.phone).trim().slice(0, 32) : existing.phone,
          whatsappEnabled:
            input.whatsappEnabled !== undefined ? Boolean(input.whatsappEnabled) : existing.whatsappEnabled,
          categories: mode === 'preferences_only' ? finalCategories : existing.categories,
          regions: mode === 'preferences_only' ? finalRegions : existing.regions,
          frequency: mode === 'preferences_only' ? finalFrequency : existing.frequency,
          source: existing.source || finalSource,
          status: 'active',
          active: true,
          unsubscribeToken: token,
          unsubscribeUrl: buildUnsubscribeUrl(baseUrl, token),
          updatedAt: mode === 'preferences_only' ? now : existing.updatedAt || now
        };
      } else if (!wasActive && mode === 'preferences_only' && input.reactivate !== true) {
        // Updating preferences for an unsubscribed/unverified user must NOT silently activate them
        stayedUnsubscribed = true;
        subscriberRecord = {
          ...existing,
          email: normalized,
          userId: input.userId || existing.userId,
          phone: input.phone !== undefined ? String(input.phone).trim().slice(0, 32) : existing.phone,
          whatsappEnabled:
            input.whatsappEnabled !== undefined ? Boolean(input.whatsappEnabled) : existing.whatsappEnabled,
          categories: finalCategories,
          regions: finalRegions,
          frequency: finalFrequency,
          source: finalSource,
          status: existing.status === 'pending_verification' ? 'pending_verification' : 'unsubscribed',
          active: false,
          unsubscribeToken: token,
          unsubscribeUrl: buildUnsubscribeUrl(baseUrl, token),
          updatedAt: now
        };
      } else {
        // Pending verification OR unsubscribed user requesting to subscribe -> require fresh email verification!
        pendingRateState = this.checkAndBumpVerificationRateLimit(existing, nowMs);
        rawVerificationToken = generateVerificationToken();
        verificationExpiresAt = new Date(nowMs + VERIFICATION_TOKEN_TTL_MS).toISOString();
        verificationRequired = true;

        // Preserve previous verificationSentAt / verificationSendCount until the provider actually accepts the email
        subscriberRecord = {
          ...existing,
          email: normalized,
          userId: input.userId || existing.userId,
          phone: input.phone !== undefined ? String(input.phone).trim().slice(0, 32) : existing.phone,
          whatsappEnabled:
            input.whatsappEnabled !== undefined ? Boolean(input.whatsappEnabled) : existing.whatsappEnabled,
          categories: finalCategories,
          regions: finalRegions,
          frequency: finalFrequency,
          source: finalSource,
          status: 'pending_verification',
          active: false,
          emailVerified: false,
          emailVerifiedAt: null,
          verificationTokenHash: hashVerificationToken(rawVerificationToken),
          verificationTokenExpiresAt: verificationExpiresAt,
          verificationSentAt: existing.verificationSentAt || null,
          verificationSendCount: existing.verificationSendCount || 0,
          verificationWindowStartedAt: existing.verificationWindowStartedAt || null,
          consentGiven: true,
          consentTimestamp: now,
          unsubscribeToken: token,
          unsubscribeUrl: buildUnsubscribeUrl(baseUrl, token),
          unsubscribedAt: null,
          updatedAt: now
        };
      }
    } else {
      const token = generateUnsubscribeToken();
      rawVerificationToken = generateVerificationToken();
      verificationExpiresAt = new Date(nowMs + VERIFICATION_TOKEN_TTL_MS).toISOString();
      verificationRequired = true;
      pendingRateState = { sendCount: 1, windowStartedAt: now };

      subscriberRecord = {
        id: buildCanonicalSubscriberId(normalized),
        ...(input.userId ? { userId: String(input.userId) } : {}),
        email: normalized,
        phone: typeof input.phone === 'string' ? input.phone.trim().slice(0, 32) : '',
        whatsappEnabled: Boolean(input.whatsappEnabled),
        categories: finalCategories,
        regions: finalRegions,
        frequency: finalFrequency,
        status: 'pending_verification',
        active: false,
        emailVerified: false,
        emailVerifiedAt: null,
        verificationTokenHash: hashVerificationToken(rawVerificationToken),
        verificationTokenExpiresAt: verificationExpiresAt,
        verificationSentAt: null,
        verificationSendCount: 0,
        verificationWindowStartedAt: null,
        source: finalSource,
        consentGiven: true,
        consentTimestamp: now,
        unsubscribeToken: token,
        unsubscribeUrl: buildUnsubscribeUrl(baseUrl, token),
        lastAlertSentAt: null,
        lastAlertTitle: null,
        sentOpportunityIds: [],
        alertsCount: 0,
        unsubscribedAt: null,
        createdAt: now,
        updatedAt: now
      };
    }

    const sanitized = sanitizeSubscriberForPersistence(subscriberRecord, baseUrl);
    const fsWrite = await this.writeToFirestore(sanitized, authToken);

    this.subscribersByEmail.set(sanitized.email, sanitized);
    const localSynced = this.persistToDisk();

    const persistence: PersistenceResult = {
      firestoreSynced: fsWrite.ok,
      localSynced,
      durable: fsWrite.ok || localSynced,
      driver: fsWrite.driver,
      ...(fsWrite.error ? { error: fsWrite.error } : {})
    };

    let finalSubscriber = sanitized;
    let emailSent = false;
    let deliveryStatus: VerificationDeliveryStatus | undefined;
    let emailProvider: string | undefined;
    let emailError: string | undefined;
    let retryAfterSeconds: number | undefined;

    if (verificationRequired && rawVerificationToken && verificationExpiresAt && persistence.durable) {
      const sendRes = await sendVerificationEmail(sanitized.email, rawVerificationToken, verificationExpiresAt, {
        baseUrl,
        verificationTransport
      });
      emailSent = sendRes.sent;
      deliveryStatus = sendRes.deliveryStatus;
      emailProvider = sendRes.provider;
      emailError = sendRes.error;

      if (sendRes.sent) {
        retryAfterSeconds = Math.ceil(VERIFICATION_RESEND_COOLDOWN_MS / 1000);
        finalSubscriber = sanitizeSubscriberForPersistence(
          {
            ...sanitized,
            verificationSentAt: now,
            verificationSendCount: pendingRateState?.sendCount ?? 1,
            verificationWindowStartedAt: pendingRateState?.windowStartedAt ?? now,
            verificationEmailStatus: 'accepted',
            verificationEmailProvider: sendRes.provider,
            verificationEmailMessageId: sendRes.messageId || null,
            verificationEmailAcceptedAt: now,
            verificationEmailError: null,
            updatedAt: now
          },
          baseUrl
        );
      } else {
        console.warn('[AlertsStore] Verification email not accepted:', sendRes.error || sendRes.provider);
        // Do NOT bump verificationSentAt / verificationSendCount on failed send so user is never locked out by cooldown
        finalSubscriber = sanitizeSubscriberForPersistence(
          {
            ...sanitized,
            verificationEmailStatus: sendRes.deliveryStatus,
            verificationEmailProvider: sendRes.provider,
            verificationEmailError: sendRes.error || 'Email delivery failed.',
            updatedAt: now
          },
          baseUrl
        );
      }

      const postWrite = await this.writeToFirestore(finalSubscriber, authToken);
      this.subscribersByEmail.set(finalSubscriber.email, finalSubscriber);
      const postLocal = this.persistToDisk();
      persistence.firestoreSynced = persistence.firestoreSynced || postWrite.ok;
      persistence.localSynced = postLocal;
      persistence.durable = persistence.firestoreSynced || postLocal;
    }

    let message: string = VERIFICATION_MESSAGES.sent;
    if (stayedUnsubscribed) {
      message = 'Your alert preferences were updated, and your subscription remains inactive.';
    } else if (alreadyVerified) {
      message =
        mode === 'preferences_only'
          ? 'Your alert preferences have been successfully updated. You are already an active subscriber.'
          : VERIFICATION_MESSAGES.alreadyVerified;
    } else if (verificationRequired && !emailSent) {
      message =
        deliveryStatus === 'unconfigured'
          ? VERIFICATION_MESSAGES.unconfigured
          : VERIFICATION_MESSAGES.sendFailed;
    }

    return {
      subscriber: finalSubscriber,
      alreadySubscribed,
      alreadyVerified,
      verificationRequired,
      emailSent,
      ...(deliveryStatus ? { deliveryStatus } : {}),
      ...(emailProvider ? { emailProvider } : {}),
      ...(emailError ? { emailError } : {}),
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      reactivated: wasReactivated,
      isNew: !existing,
      preferencesOnly: stayedUnsubscribed,
      message,
      persistence
    };
  }

  async verifyEmailByToken(
    rawToken: string,
    options: { authToken?: string; baseUrl?: string } = {}
  ): Promise<{
    subscriber: ServerAlertSubscriber;
    alreadyVerified: boolean;
    message: string;
    persistence: PersistenceResult;
  }> {
    const { authToken, baseUrl = 'https://www.opportunityghana.site' } = options;
    const cleanToken = typeof rawToken === 'string' ? rawToken.trim() : '';
    if (!cleanToken || cleanToken.length < 32) {
      throw new AlertHttpError(400, VERIFICATION_MESSAGES.invalid, 'invalid_token');
    }

    const target = await this.findByVerificationToken(cleanToken, authToken, baseUrl);
    if (!target) {
      throw new AlertHttpError(400, VERIFICATION_MESSAGES.invalid, 'invalid_token');
    }

    if (target.emailVerified === true && target.status === 'active' && target.active === true) {
      return {
        subscriber: target,
        alreadyVerified: true,
        message: VERIFICATION_MESSAGES.alreadyVerified,
        persistence: { firestoreSynced: false, localSynced: true, durable: true, driver: 'existing' }
      };
    }

    const expiresMs = target.verificationTokenExpiresAt ? new Date(target.verificationTokenExpiresAt).getTime() : 0;
    if (!expiresMs || Number.isNaN(expiresMs) || Date.now() > expiresMs) {
      throw new AlertHttpError(410, VERIFICATION_MESSAGES.expired, 'verification_expired');
    }

    const now = new Date().toISOString();
    const updated = sanitizeSubscriberForPersistence(
      {
        ...target,
        status: 'active',
        active: true,
        emailVerified: true,
        emailVerifiedAt: now,
        verificationTokenHash: null,
        verificationTokenExpiresAt: null,
        unsubscribedAt: null,
        consentGiven: true,
        consentTimestamp: target.consentTimestamp || now,
        updatedAt: now
      },
      baseUrl
    );

    const fsWrite = await this.writeToFirestore(updated, authToken);
    this.subscribersByEmail.set(updated.email, updated);
    const localSynced = this.persistToDisk();

    return {
      subscriber: updated,
      alreadyVerified: false,
      message: VERIFICATION_MESSAGES.verified,
      persistence: {
        firestoreSynced: fsWrite.ok,
        localSynced,
        durable: fsWrite.ok || localSynced,
        driver: fsWrite.driver,
        ...(fsWrite.error ? { error: fsWrite.error } : {})
      }
    };
  }

  async resendVerificationEmail(
    email: string,
    options: {
      authToken?: string;
      baseUrl?: string;
      verificationTransport?: (payload: VerificationEmailPayload) => Promise<void>;
    } = {}
  ): Promise<{
    sent: boolean;
    alreadyVerified: boolean;
    matchedSubscriber: boolean;
    deliveryStatus?: VerificationDeliveryStatus;
    emailProvider?: string;
    emailError?: string;
    retryAfterSeconds?: number;
    subscriber?: ServerAlertSubscriber;
    message: string;
    persistence?: PersistenceResult;
  }> {
    const { authToken, baseUrl = 'https://www.opportunityghana.site', verificationTransport } = options;
    const normalized = normalizeAlertEmail(email);
    if (!isValidAlertEmail(normalized)) {
      throw new AlertHttpError(400, 'Please enter a valid email address (e.g. name@domain.com).', 'invalid_email');
    }

    const existing = await this.findByEmail(normalized, authToken, baseUrl);
    if (!existing) {
      // Do not reveal whether an email address is registered
      return {
        sent: false,
        alreadyVerified: false,
        matchedSubscriber: false,
        message: 'If this email address is pending verification, a verification email will be accepted for processing.'
      };
    }

    if (isSubscriberActive(existing) && isSubscriberVerified(existing)) {
      return {
        sent: false,
        alreadyVerified: true,
        matchedSubscriber: true,
        subscriber: existing,
        message: VERIFICATION_MESSAGES.alreadyVerified
      };
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const rateState = this.checkAndBumpVerificationRateLimit(existing, nowMs);
    const rawVerificationToken = generateVerificationToken();
    const verificationExpiresAt = new Date(nowMs + VERIFICATION_TOKEN_TTL_MS).toISOString();

    // Persist the rotated token BEFORE sending, without advancing cooldown/send counters yet
    const prepared = sanitizeSubscriberForPersistence(
      {
        ...existing,
        status: 'pending_verification',
        active: false,
        emailVerified: false,
        emailVerifiedAt: null,
        verificationTokenHash: hashVerificationToken(rawVerificationToken),
        verificationTokenExpiresAt: verificationExpiresAt,
        verificationSentAt: existing.verificationSentAt || null,
        verificationSendCount: existing.verificationSendCount || 0,
        verificationWindowStartedAt: existing.verificationWindowStartedAt || null,
        unsubscribedAt: null,
        updatedAt: now
      },
      baseUrl
    );

    const fsWrite = await this.writeToFirestore(prepared, authToken);
    this.subscribersByEmail.set(prepared.email, prepared);
    const localSynced = this.persistToDisk();

    const persistence: PersistenceResult = {
      firestoreSynced: fsWrite.ok,
      localSynced,
      durable: fsWrite.ok || localSynced,
      driver: fsWrite.driver,
      ...(fsWrite.error ? { error: fsWrite.error } : {})
    };

    if (!persistence.durable) {
      throw new AlertHttpError(
        503,
        'Unable to process your verification request right now. Please try again in a moment.',
        'persistence_unavailable'
      );
    }

    const sendRes = await sendVerificationEmail(prepared.email, rawVerificationToken, verificationExpiresAt, {
      baseUrl,
      verificationTransport
    });

    let finalSubscriber: ServerAlertSubscriber;
    let retryAfterSeconds: number | undefined;
    let message: string;

    if (sendRes.sent) {
      retryAfterSeconds = Math.ceil(VERIFICATION_RESEND_COOLDOWN_MS / 1000);
      message = VERIFICATION_MESSAGES.sent;
      finalSubscriber = sanitizeSubscriberForPersistence(
        {
          ...prepared,
          verificationSentAt: now,
          verificationSendCount: rateState.sendCount,
          verificationWindowStartedAt: rateState.windowStartedAt,
          verificationEmailStatus: 'accepted',
          verificationEmailProvider: sendRes.provider,
          verificationEmailMessageId: sendRes.messageId || null,
          verificationEmailAcceptedAt: now,
          verificationEmailError: null,
          updatedAt: now
        },
        baseUrl
      );
    } else {
      console.warn('[AlertsStore] Resend verification email not accepted:', sendRes.error || sendRes.provider);
      message =
        sendRes.deliveryStatus === 'unconfigured'
          ? VERIFICATION_MESSAGES.unconfigured
          : VERIFICATION_MESSAGES.sendFailed;
      // Leave verificationSentAt / verificationSendCount unchanged so failed sends never trigger a cooldown lockout
      finalSubscriber = sanitizeSubscriberForPersistence(
        {
          ...prepared,
          verificationEmailStatus: sendRes.deliveryStatus,
          verificationEmailProvider: sendRes.provider,
          verificationEmailError: sendRes.error || 'Email delivery failed.',
          updatedAt: now
        },
        baseUrl
      );
    }

    const postWrite = await this.writeToFirestore(finalSubscriber, authToken);
    this.subscribersByEmail.set(finalSubscriber.email, finalSubscriber);
    const postLocal = this.persistToDisk();
    persistence.firestoreSynced = persistence.firestoreSynced || postWrite.ok;
    persistence.localSynced = postLocal;
    persistence.durable = persistence.firestoreSynced || postLocal;

    return {
      sent: sendRes.sent,
      alreadyVerified: false,
      matchedSubscriber: true,
      deliveryStatus: sendRes.deliveryStatus,
      emailProvider: sendRes.provider,
      ...(sendRes.error ? { emailError: sendRes.error } : {}),
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      subscriber: finalSubscriber,
      message,
      persistence
    };
  }

  async updatePreferencesByToken(
    input: {
      token: string;
      categories?: string[];
      regions?: string[];
      frequency?: string;
      reactivate?: boolean;
      consentGiven?: boolean;
    },
    options: { authToken?: string; baseUrl?: string } = {}
  ): Promise<{
    subscriber: ServerAlertSubscriber;
    reactivated: boolean;
    message: string;
    persistence: PersistenceResult;
  }> {
    const { authToken, baseUrl = 'https://www.opportunityghana.site' } = options;
    const sub = await this.findByToken(input.token, authToken, baseUrl);
    if (!sub) {
      throw new AlertHttpError(404, 'Invalid or expired preference management link.', 'invalid_token');
    }

    if (Array.isArray(input.categories) && input.categories.length === 0) {
      throw new AlertHttpError(400, 'Please select at least one opportunity category.', 'categories_required');
    }

    const now = new Date().toISOString();
    const isVerified = isSubscriberVerified(sub);
    const wasUnsubscribed = !isSubscriberActive(sub);
    const wantsReactivate = Boolean(input.reactivate && input.consentGiven === true);

    if (input.reactivate && input.consentGiven !== true) {
      throw new AlertHttpError(400, 'Please confirm your consent to reactivate email alerts.', 'consent_required');
    }

    if (wantsReactivate && !isVerified) {
      throw new AlertHttpError(
        403,
        'Please verify your email address before activating alerts.',
        'verification_required'
      );
    }

    const nextStatus: 'pending_verification' | 'active' | 'unsubscribed' = !isVerified
      ? 'pending_verification'
      : wasUnsubscribed && !wantsReactivate
        ? 'unsubscribed'
        : 'active';

    const updated: ServerAlertSubscriber = sanitizeSubscriberForPersistence(
      {
        ...sub,
        categories:
          Array.isArray(input.categories) && input.categories.length > 0
            ? normalizeCategories(input.categories)
            : sub.categories,
        regions:
          Array.isArray(input.regions) && input.regions.length > 0 ? normalizeRegions(input.regions) : sub.regions,
        frequency: normalizeFrequency(input.frequency, sub.frequency),
        status: nextStatus,
        active: nextStatus === 'active',
        unsubscribedAt: nextStatus === 'unsubscribed' ? sub.unsubscribedAt || now : null,
        consentGiven: wantsReactivate ? true : sub.consentGiven,
        consentTimestamp: wantsReactivate ? now : sub.consentTimestamp,
        updatedAt: now
      },
      baseUrl
    );

    const fsWrite = await this.writeToFirestore(updated, authToken);
    this.subscribersByEmail.set(updated.email, updated);
    const localSynced = this.persistToDisk();

    const persistence: PersistenceResult = {
      firestoreSynced: fsWrite.ok,
      localSynced,
      durable: fsWrite.ok || localSynced,
      driver: fsWrite.driver,
      ...(fsWrite.error ? { error: fsWrite.error } : {})
    };

    const reactivated = wasUnsubscribed && wantsReactivate;
    const message = reactivated
      ? 'Welcome back! Your preferences were saved and your email alerts have been reactivated.'
      : updated.status === 'pending_verification'
        ? VERIFICATION_MESSAGES.sent
        : updated.status === 'unsubscribed'
          ? 'Your category preferences have been updated. Your subscription remains unsubscribed.'
          : 'Your email alert preferences have been updated.';

    return { subscriber: updated, reactivated, message, persistence };
  }

  async unsubscribe(
    input: { token?: string; email?: string },
    options: { authToken?: string; baseUrl?: string } = {}
  ): Promise<{
    subscriber: ServerAlertSubscriber;
    alreadyUnsubscribed: boolean;
    message: string;
    persistence: PersistenceResult;
  }> {
    const { authToken, baseUrl = 'https://www.opportunityghana.site' } = options;

    let target: ServerAlertSubscriber | null = null;
    if (input.token && typeof input.token === 'string') {
      target = await this.findByToken(input.token, authToken, baseUrl);
      if (!target) {
        throw new AlertHttpError(404, 'Unsubscribe link is invalid or could not be matched to a subscriber.', 'invalid_token');
      }
    } else if (input.email && typeof input.email === 'string') {
      const normalized = normalizeAlertEmail(input.email);
      if (!isValidAlertEmail(normalized)) {
        throw new AlertHttpError(400, 'Please enter a valid email address to unsubscribe.', 'invalid_email');
      }
      target = await this.findByEmail(normalized, authToken, baseUrl);
      if (!target) {
        throw new AlertHttpError(404, 'No subscription found for that email address.', 'not_found');
      }
    } else {
      throw new AlertHttpError(400, 'A valid unsubscribe token or email address is required.', 'missing_identifier');
    }

    const alreadyUnsubscribed = target.status === 'unsubscribed' || target.active === false;
    const now = new Date().toISOString();

    const updated: ServerAlertSubscriber = sanitizeSubscriberForPersistence(
      {
        ...target,
        status: 'unsubscribed',
        active: false,
        unsubscribedAt: target.unsubscribedAt || now,
        updatedAt: alreadyUnsubscribed ? target.updatedAt || now : now
      },
      baseUrl
    );

    const fsWrite = await this.writeToFirestore(updated, authToken);
    this.subscribersByEmail.set(updated.email, updated);
    const localSynced = this.persistToDisk();

    const persistence: PersistenceResult = {
      firestoreSynced: fsWrite.ok,
      localSynced,
      durable: fsWrite.ok || localSynced,
      driver: fsWrite.driver,
      ...(fsWrite.error ? { error: fsWrite.error } : {})
    };

    const message = alreadyUnsubscribed
      ? 'You are already unsubscribed from Opportunity Ghana email alerts.'
      : 'You have been successfully unsubscribed from Opportunity Ghana email alerts.';

    return {
      subscriber: updated,
      alreadyUnsubscribed,
      message,
      persistence
    };
  }

  async setSubscriberStatusAdmin(
    idOrEmail: string,
    status: 'active' | 'unsubscribed',
    options: { authToken?: string; baseUrl?: string } = {}
  ): Promise<{ subscriber: ServerAlertSubscriber; persistence: PersistenceResult }> {
    const { authToken, baseUrl = 'https://www.opportunityghana.site' } = options;
    const target = await this.findByIdOrEmail(idOrEmail, authToken, baseUrl);
    if (!target) {
      throw new AlertHttpError(404, 'Subscriber not found.', 'not_found');
    }

    const now = new Date().toISOString();
    const isNowActive = status === 'active';
    const updated = sanitizeSubscriberForPersistence(
      {
        ...target,
        status,
        active: isNowActive,
        unsubscribedAt: isNowActive ? null : target.unsubscribedAt || now,
        consentTimestamp: isNowActive ? target.consentTimestamp || now : target.consentTimestamp,
        updatedAt: now
      },
      baseUrl
    );

    const fsWrite = await this.writeToFirestore(updated, authToken);
    this.subscribersByEmail.set(updated.email, updated);
    const localSynced = this.persistToDisk();

    return {
      subscriber: updated,
      persistence: {
        firestoreSynced: fsWrite.ok,
        localSynced,
        durable: fsWrite.ok || localSynced,
        driver: fsWrite.driver
      }
    };
  }

  async deleteSubscriberAdmin(idOrEmail: string, options: { authToken?: string } = {}): Promise<{ id: string }> {
    const target = await this.findByIdOrEmail(idOrEmail, options.authToken);
    const docId = target?.id || idOrEmail;
    if (target) {
      this.subscribersByEmail.delete(target.email);
      this.persistToDisk();
    }
    await this.deleteFromFirestore(docId, options.authToken);
    return { id: docId };
  }

  async dispatchDailyAlerts(
    opportunities: any[],
    options: { authToken?: string; baseUrl?: string; transport?: (payload: any) => Promise<void> } = {}
  ): Promise<{
    sentCount: number;
    skippedNoMatchCount: number;
    excludedUnsubscribedCount: number;
    failedCount: number;
    timestamp: string;
    leadOpportunity: string | null;
    dispatches: Array<{
      email: string;
      status: 'sent' | 'queued' | 'skipped' | 'failed';
      matchedCount: number;
      unsubscribeUrl: string;
      headers: Record<string, string>;
      error?: string;
    }>;
  }> {
    const { authToken, baseUrl = 'https://www.opportunityghana.site', transport } = options;
    await this.hydrateFromFirestore(authToken, baseUrl);

    const allSubscribers = Array.from(this.subscribersByEmail.values());
    const activeSubscribers = allSubscribers.filter((s) => isSubscriberActive(s));
    const excludedUnsubscribedCount = allSubscribers.length - activeSubscribers.length;
    const now = new Date().toISOString();

    const openOpps = opportunities.filter((o) => {
      if (!o || (o.status && o.status !== 'published')) return false;
      if (o.deadline) {
        const dl = new Date(o.deadline);
        if (!Number.isNaN(dl.getTime()) && dl.getTime() < Date.now() - 86400000) return false;
      }
      return true;
    });

    let sentCount = 0;
    let skippedNoMatchCount = 0;
    let failedCount = 0;
    let leadOpportunity: string | null = openOpps[0]?.title || null;
    const dispatches: Array<{
      email: string;
      status: 'sent' | 'queued' | 'skipped' | 'failed';
      matchedCount: number;
      unsubscribeUrl: string;
      headers: Record<string, string>;
      error?: string;
    }> = [];

    const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
    const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
    const webhookUrl = (process.env.ALERT_DISPATCH_WEBHOOK_URL || '').trim();

    for (const rawSub of activeSubscribers) {
      const sub = sanitizeSubscriberForPersistence(rawSub, baseUrl);
      const alreadySentSet = new Set(sub.sentOpportunityIds || []);

      const matchingOpps = openOpps.filter((opp) => {
        if (opp.id && alreadySentSet.has(opp.id)) return false;

        const subCats = Array.isArray(sub.categories) ? sub.categories : [];
        const catMatch =
          subCats.length === 0 || (opp.category ? categoryMatchesFilter(subCats, String(opp.category)) : true);
        if (!catMatch) return false;

        const subRegs = Array.isArray(sub.regions) ? sub.regions : ['All Ghana'];
        if (subRegs.length === 0 || subRegs.some((r) => r.toLowerCase() === 'all ghana')) {
          return true;
        }
        const oppLoc = `${opp.region || ''} ${opp.location || ''} ${opp.locationType || ''}`.toLowerCase();
        return subRegs.some((r) => oppLoc.includes(r.toLowerCase()));
      });

      const selectedOpps = matchingOpps.slice(0, 5);
      const unsubscribeUrl = buildUnsubscribeUrl(baseUrl, sub.unsubscribeToken);
      const apiUnsubscribeUrl = buildApiUnsubscribeUrl(baseUrl, sub.unsubscribeToken);
      const preferencesUrl = buildPreferencesUrl(baseUrl, sub.unsubscribeToken);
      const headers = {
        'List-Unsubscribe': `<${apiUnsubscribeUrl}>, <${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
      };

      if (selectedOpps.length === 0) {
        skippedNoMatchCount++;
        dispatches.push({
          email: sub.email,
          status: 'skipped',
          matchedCount: 0,
          unsubscribeUrl,
          headers
        });
        continue;
      }

      const recipientTopTitle = selectedOpps[0]?.title || leadOpportunity || 'Verified Opportunity Alerts';
      if (!leadOpportunity) leadOpportunity = recipientTopTitle;

      const emailPayload = {
        to: sub.email,
        subject: `Opportunity Ghana Alerts: ${recipientTopTitle}`,
        categories: sub.categories,
        regions: sub.regions,
        opportunities: selectedOpps.map((o) => ({
          id: o.id,
          title: o.title,
          category: o.category,
          deadline: o.deadline,
          url: `${baseUrl}/opportunities/${o.slug || o.id}`
        })),
        unsubscribeUrl,
        apiUnsubscribeUrl,
        preferencesUrl,
        headers
      };

      let deliveryStatus: 'sent' | 'queued' = 'queued';
      try {
        if (transport) {
          await transport(emailPayload);
          deliveryStatus = 'sent';
        } else if (webhookUrl) {
          const resp = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(emailPayload),
            signal: AbortSignal.timeout(8000)
          });
          if (!resp.ok) {
            throw new Error(`Webhook returned HTTP ${resp.status}`);
          }
          deliveryStatus = 'sent';
        } else if (brevoApiKey) {
          const listHtml = selectedOpps
            .map(
              (o) =>
                `<li><strong>${escapeHtml(o.title || '')}</strong> (${escapeHtml(o.category || 'Opportunity')}) — Deadline: ${escapeHtml(o.deadline || 'Open')} — <a href="${escapeHtml(`${baseUrl}/opportunities/${o.slug || o.id}`)}">View Details</a></li>`
            )
            .join('');
          const listText = selectedOpps
            .map(
              (o) =>
                `- ${o.title} (${o.category || 'Opportunity'}) — Deadline: ${o.deadline || 'Open'} — ${baseUrl}/opportunities/${o.slug || o.id}`
            )
            .join('\n');
          const brevoRes = await sendTransactionalEmailViaBrevo({
            to: sub.email,
            subject: emailPayload.subject,
            headers,
            html: `<p>Here are your latest verified opportunities from Opportunity Ghana:</p><ul>${listHtml}</ul><p><a href="${escapeHtml(preferencesUrl)}">Manage alert preferences</a> | <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe in one click</a></p>`,
            text: `Here are your latest verified opportunities from Opportunity Ghana:\n\n${listText}\n\nManage preferences: ${preferencesUrl}\nUnsubscribe: ${unsubscribeUrl}`
          });
          if (!brevoRes.sent) {
            throw new Error(brevoRes.error || 'Brevo delivery failed');
          }
          deliveryStatus = 'sent';
        } else if (resendApiKey) {
          const fromEmail = process.env.RESEND_FROM_EMAIL || 'alerts@opportunityghana.site';
          const listHtml = selectedOpps
            .map(
              (o) =>
                `<li><strong>${o.title}</strong> (${o.category || 'Opportunity'}) — Deadline: ${o.deadline || 'Open'} — <a href="${baseUrl}/opportunities/${o.slug || o.id}">View Details</a></li>`
            )
            .join('');
          const resp = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              from: `Opportunity Ghana <${fromEmail}>`,
              to: [sub.email],
              subject: emailPayload.subject,
              headers,
              html: `<p>Here are your latest verified opportunities from Opportunity Ghana:</p><ul>${listHtml}</ul><p><a href="${preferencesUrl}">Manage alert preferences</a> | <a href="${unsubscribeUrl}">Unsubscribe in one click</a></p>`
            }),
            signal: AbortSignal.timeout(8000)
          });
          if (!resp.ok) {
            throw new Error(`Resend returned HTTP ${resp.status}`);
          }
          deliveryStatus = 'sent';
        }
      } catch (sendErr: any) {
        failedCount++;
        dispatches.push({
          email: sub.email,
          status: 'failed',
          matchedCount: selectedOpps.length,
          unsubscribeUrl,
          headers,
          error: sendErr?.message || 'Delivery failed'
        });
        continue;
      }

      const newSentIds = Array.from(
        new Set([...(sub.sentOpportunityIds || []), ...selectedOpps.map((o) => o.id).filter(Boolean)])
      ).slice(-200);

      const updated: ServerAlertSubscriber = {
        ...sub,
        unsubscribeUrl,
        lastAlertSentAt: now,
        lastAlertTitle: recipientTopTitle,
        sentOpportunityIds: newSentIds,
        alertsCount: (sub.alertsCount || 0) + 1,
        updatedAt: now
      };

      this.subscribersByEmail.set(updated.email, updated);
      await this.writeToFirestore(updated, authToken);
      sentCount++;
      dispatches.push({
        email: updated.email,
        status: deliveryStatus,
        matchedCount: selectedOpps.length,
        unsubscribeUrl,
        headers
      });
    }

    this.persistToDisk();

    return {
      sentCount,
      skippedNoMatchCount,
      excludedUnsubscribedCount,
      failedCount,
      timestamp: now,
      leadOpportunity,
      dispatches
    };
  }
}

export const alertsStore = new AlertsStore();
