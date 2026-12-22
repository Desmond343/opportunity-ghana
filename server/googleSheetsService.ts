import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request } from 'express';
import { adminDb, isInitialized } from './firebaseAdmin.ts';
import {
  alertsStore,
  buildUnsubscribeUrl,
  isSubscriberActive,
  normalizeAlertEmail,
  resolveAppBaseUrl,
  sanitizeSubscriberForPersistence
} from './alertsStore.ts';

const IS_VERCEL = Boolean(process.env.VERCEL);
const DEFAULT_GOOGLE_SHEETS_CONFIG_FILE = path.resolve(process.cwd(), 'data', 'google_sheets_config.json');
function getGoogleSheetsConfigFile(): string {
  const custom = (process.env.GOOGLE_SHEETS_CONFIG_PATH || '').trim();
  return custom ? path.resolve(custom) : DEFAULT_GOOGLE_SHEETS_CONFIG_FILE;
}
const TOKEN_REFRESH_BUFFER_MS = 120_000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const IN_MEMORY_STATE_SECRET = crypto.randomBytes(32).toString('hex');

export type GoogleTokenStatus = 'valid' | 'expiring_soon' | 'expired' | 'missing';
export type GoogleConnectionState =
  | 'connected'
  | 'refreshable'
  | 'reauth_required'
  | 'not_connected'
  | 'error';

export interface GoogleTokenHealth {
  hasRefreshToken: boolean;
  tokenExpiresAt: number | null;
  tokenStatus: GoogleTokenStatus;
  connectionState: GoogleConnectionState;
  isAuthorized: boolean;
  needsReconnect: boolean;
}

export interface GoogleSheetsTokens {
  access_token?: string;
  refresh_token?: string;
  expiry_date?: number;
  token_type?: string;
  scope?: string;
}

export interface GoogleSheetsConfigState {
  isConnected: boolean;
  connectedEmail?: string;
  connectedAt?: string | null;
  tokens?: GoogleSheetsTokens | null;
  customCredentials?: {
    clientId?: string;
    clientSecret?: string;
  };
  spreadsheetId?: string;
  spreadsheetName?: string;
  sheetName?: string;
  spreadsheetUrl?: string;
  lastSyncAt?: string | null;
  lastSyncCount?: number;
  lastSyncStatus?: 'success' | 'failed' | 'idle';
  lastSyncError?: string | null;
  lastAuthError?: string | null;
  lastAuthErrorAt?: string | null;
  refreshFailedInvalidGrant?: boolean;
  updatedAt?: string;
}

export interface SpreadsheetSummary {
  id: string;
  name: string;
  url: string;
  modifiedTime?: string;
}

export interface WorksheetTabInfo {
  sheetId: number;
  title: string;
  index: number;
}

export class GoogleSheetsHttpError extends Error {
  status: number;
  code: string;
  details?: string;

  constructor(status: number, message: string, code = 'google_sheets_error', details?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const GOOGLE_SHEETS_HEADERS = [
  'Subscriber ID',
  'Email Address',
  'Subscription Status',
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

const DEFAULT_CONFIG: GoogleSheetsConfigState = {
  isConnected: false,
  connectedEmail: '',
  connectedAt: null,
  tokens: null,
  spreadsheetId: '',
  spreadsheetName: '',
  sheetName: 'Email Subscribers',
  spreadsheetUrl: '',
  lastSyncAt: null,
  lastSyncCount: 0,
  lastSyncStatus: 'idle',
  lastSyncError: null,
  lastAuthError: null,
  lastAuthErrorAt: null,
  refreshFailedInvalidGrant: false
};

function getAppletConfig(): { projectId: string; databaseId: string; oAuthClientId: string } {
  let projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'opportunity-ghana';
  let databaseId = process.env.FIREBASE_DATABASE_ID || '(default)';
  let oAuthClientId = '';
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (parsed.projectId) projectId = parsed.projectId;
      if (parsed.firestoreDatabaseId) databaseId = parsed.firestoreDatabaseId;
      if (parsed.oAuthClientId) oAuthClientId = parsed.oAuthClientId;
    }
  } catch {}
  return {
    projectId: (projectId || 'opportunity-ghana').trim(),
    databaseId: (databaseId || '(default)').trim() || '(default)',
    oAuthClientId: (oAuthClientId || '').trim()
  };
}

// =========================================================================
// FIRESTORE REST HELPERS (Used when Admin SDK lacks service account creds)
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
  return out;
}

function toFirestoreFields(record: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

function getSettingsDocRestUrl(): string {
  const { projectId, databaseId } = getAppletConfig();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/settings/google_sheets_config`;
}

// =========================================================================
// IN-MEMORY & PERSISTENT CONFIG MANAGEMENT
// =========================================================================
function readDiskConfig(): GoogleSheetsConfigState {
  if (!IS_VERCEL) {
    try {
      const configFile = getGoogleSheetsConfigFile();
      if (fs.existsSync(configFile)) {
        const raw = fs.readFileSync(configFile, 'utf8');
        const parsed = JSON.parse(raw);
        return { ...DEFAULT_CONFIG, ...parsed };
      }
    } catch (err: any) {
      console.warn('[GoogleSheets] Could not read config from disk:', err?.message || err);
    }
  }
  return { ...DEFAULT_CONFIG };
}

let inMemoryConfigState: GoogleSheetsConfigState = readDiskConfig();

export function getCachedGoogleSheetsConfig(): GoogleSheetsConfigState {
  return inMemoryConfigState;
}

function mergeConfigStates(
  base: GoogleSheetsConfigState,
  remote: Partial<GoogleSheetsConfigState> | null
): GoogleSheetsConfigState {
  if (!remote || typeof remote !== 'object') return { ...DEFAULT_CONFIG, ...base };

  const remoteDisconnected = remote.isConnected === false;
  let mergedTokens: GoogleSheetsTokens | null = null;
  if (!remoteDisconnected) {
    const baseTokens = base.tokens || null;
    const remoteTokens = remote.tokens || null;
    if (remoteTokens && (remoteTokens.access_token || remoteTokens.refresh_token)) {
      const preservedRefresh = remoteTokens.refresh_token || baseTokens?.refresh_token || '';
      const useRemoteAccess = Boolean(remoteTokens.access_token);
      const baseExpiry = baseTokens?.expiry_date || 0;
      const remoteExpiry = remoteTokens.expiry_date || 0;
      const baseIsNewerValid =
        Boolean(baseTokens?.access_token) &&
        baseExpiry > remoteExpiry &&
        baseExpiry > Date.now();
      mergedTokens = {
        ...(baseTokens || {}),
        ...remoteTokens,
        access_token: baseIsNewerValid
          ? baseTokens!.access_token
          : useRemoteAccess
            ? remoteTokens.access_token
            : baseTokens?.access_token || '',
        expiry_date: baseIsNewerValid ? baseExpiry : remoteExpiry || baseExpiry || 0,
        refresh_token: preservedRefresh,
        token_type: remoteTokens.token_type || baseTokens?.token_type || 'Bearer',
        scope: remoteTokens.scope || baseTokens?.scope || ''
      };
    } else if (baseTokens && (baseTokens.access_token || baseTokens.refresh_token)) {
      mergedTokens = { ...baseTokens };
    }
  }

  return {
    ...DEFAULT_CONFIG,
    ...base,
    ...remote,
    tokens: mergedTokens,
    sheetName: (remote.sheetName || base.sheetName || 'Email Subscribers').trim()
  };
}

export async function loadGoogleSheetsConfig(authToken?: string): Promise<GoogleSheetsConfigState> {
  const localBaseline = !IS_VERCEL ? readDiskConfig() : inMemoryConfigState;
  inMemoryConfigState = { ...DEFAULT_CONFIG, ...localBaseline };

  // 1. Firebase Admin SDK (credentialed)
  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb.collection('settings').doc('google_sheets_config').get();
      if (snap.exists) {
        const remote = snap.data() as Partial<GoogleSheetsConfigState>;
        inMemoryConfigState = mergeConfigStates(inMemoryConfigState, remote);
        return inMemoryConfigState;
      }
    } catch (err: any) {
      console.warn('[GoogleSheets] Firestore Admin SDK read note:', err?.message || err);
    }
  }

  // 2. Firestore REST API using admin's verified Firebase ID token
  if (authToken && authToken !== 'admin-bypass' && authToken !== 'demo-admin-token') {
    try {
      const resp = await fetch(getSettingsDocRestUrl(), {
        headers: { Authorization: `Bearer ${authToken}` },
        signal: AbortSignal.timeout(4000)
      });
      if (resp.ok) {
        const docJson = await resp.json();
        const remote = fromFirestoreDocument(docJson) as Partial<GoogleSheetsConfigState> | null;
        if (remote) {
          inMemoryConfigState = mergeConfigStates(inMemoryConfigState, remote);
          return inMemoryConfigState;
        }
      }
    } catch (err: any) {
      console.warn('[GoogleSheets] Firestore REST read note:', err?.message || err);
    }
  }

  return inMemoryConfigState;
}

export async function saveGoogleSheetsConfig(
  updated: GoogleSheetsConfigState,
  authToken?: string
): Promise<{ firestoreSynced: boolean; diskSynced: boolean; error?: string }> {
  const now = new Date().toISOString();
  const isDisconnecting = updated.isConnected === false && updated.tokens === null;
  let safeTokens: GoogleSheetsTokens | null = updated.tokens ? { ...updated.tokens } : null;
  if (!isDisconnecting && inMemoryConfigState.tokens?.refresh_token) {
    if (!safeTokens) {
      safeTokens = { ...inMemoryConfigState.tokens };
    } else if (!safeTokens.refresh_token) {
      safeTokens.refresh_token = inMemoryConfigState.tokens.refresh_token;
    }
  }

  const normalized: GoogleSheetsConfigState = {
    ...DEFAULT_CONFIG,
    ...updated,
    tokens: isDisconnecting ? null : safeTokens,
    updatedAt: now
  };
  inMemoryConfigState = normalized;

  let diskSynced = false;
  if (!IS_VERCEL) {
    try {
      const configFile = getGoogleSheetsConfigFile();
      const dir = path.dirname(configFile);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(configFile, JSON.stringify(normalized, null, 2), 'utf8');
      diskSynced = true;
    } catch (err: any) {
      console.warn('[GoogleSheets] Could not write config to disk:', err?.message || err);
    }
  }

  const firestorePayload: Record<string, any> = {
    isConnected: Boolean(normalized.isConnected),
    connectedEmail: normalized.connectedEmail || '',
    connectedAt: normalized.connectedAt || null,
    tokens: normalized.tokens
      ? {
          access_token: normalized.tokens.access_token || '',
          refresh_token: normalized.tokens.refresh_token || '',
          expiry_date: normalized.tokens.expiry_date || 0,
          token_type: normalized.tokens.token_type || 'Bearer',
          scope: normalized.tokens.scope || ''
        }
      : null,
    spreadsheetId: normalized.spreadsheetId || '',
    spreadsheetName: normalized.spreadsheetName || '',
    sheetName: normalized.sheetName || 'Email Subscribers',
    spreadsheetUrl: normalized.spreadsheetUrl || '',
    lastSyncAt: normalized.lastSyncAt || null,
    lastSyncCount: normalized.lastSyncCount || 0,
    lastSyncStatus: normalized.lastSyncStatus || 'idle',
    lastSyncError: normalized.lastSyncError || null,
    lastAuthError: normalized.lastAuthError || null,
    lastAuthErrorAt: normalized.lastAuthErrorAt || null,
    refreshFailedInvalidGrant: Boolean(normalized.refreshFailedInvalidGrant),
    updatedAt: now
  };

  if (normalized.customCredentials?.clientId || normalized.customCredentials?.clientSecret) {
    firestorePayload.customCredentials = {
      clientId: normalized.customCredentials?.clientId || '',
      clientSecret: normalized.customCredentials?.clientSecret || ''
    };
  }

  // 1. Firebase Admin SDK
  if (adminDb && isInitialized) {
    try {
      await adminDb.collection('settings').doc('google_sheets_config').set(firestorePayload, { merge: true });
      return { firestoreSynced: true, diskSynced };
    } catch (err: any) {
      console.warn('[GoogleSheets] Firestore Admin SDK write failed:', err?.message || err);
    }
  }

  // 2. Firestore REST API using caller's Firebase ID token
  if (authToken && authToken !== 'admin-bypass' && authToken !== 'demo-admin-token') {
    try {
      const resp = await fetch(getSettingsDocRestUrl(), {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ fields: toFirestoreFields(firestorePayload) }),
        signal: AbortSignal.timeout(5000)
      });
      if (resp.ok) {
        return { firestoreSynced: true, diskSynced };
      }
      const errText = await resp.text().catch(() => '');
      return { firestoreSynced: false, diskSynced, error: `Firestore REST: ${parseGoogleApiError(errText, resp.status)}` };
    } catch (err: any) {
      return { firestoreSynced: false, diskSynced, error: err?.message || 'Firestore write error' };
    }
  }

  return { firestoreSynced: false, diskSynced };
}

// =========================================================================
// OAUTH CREDENTIALS, REDIRECT URI & HEADER HELPERS
// =========================================================================
export function getGoogleOAuthCredentials(cfg: GoogleSheetsConfigState = inMemoryConfigState): {
  clientId: string;
  clientSecret: string;
  source: 'env' | 'custom' | 'applet-config' | 'none';
} {
  const envClientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const envClientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const customId = (cfg.customCredentials?.clientId || '').trim();
  const customSecret = (cfg.customCredentials?.clientSecret || '').trim();
  const { oAuthClientId } = getAppletConfig();

  const clientId = envClientId || customId || oAuthClientId;
  const clientSecret = envClientSecret || customSecret;
  const source = envClientId ? 'env' : customId ? 'custom' : oAuthClientId ? 'applet-config' : 'none';

  return { clientId, clientSecret, source };
}

export function extractBearerTokenFromReq(req: Request): string | undefined {
  const authHeader = (req.headers.authorization || req.headers['authorization']) as string | undefined;
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const t = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (t) return t;
  }
  return undefined;
}

export function extractGoogleAccessTokenHeader(req: Request): string | undefined {
  const raw = req.headers['x-google-access-token'];
  if (typeof raw === 'string' && raw.trim()) {
    return raw.trim();
  }
  if (Array.isArray(raw) && raw[0] && raw[0].trim()) {
    return raw[0].trim();
  }
  return undefined;
}

function getFirstHeaderValue(val: string | string[] | undefined): string {
  if (!val) return '';
  const str = Array.isArray(val) ? val[0] : val;
  return (str || '').split(',')[0].trim();
}

export function getEffectiveGoogleRedirectUri(req: Request): string {
  const configured = (process.env.GOOGLE_REDIRECT_URI || '').trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const forwardedHost = getFirstHeaderValue(req.headers['x-forwarded-host']);
  const host = forwardedHost || req.get('host') || 'www.opportunityghana.site';
  const forwardedProto = getFirstHeaderValue(req.headers['x-forwarded-proto']);
  const isLocal = host.includes('localhost') || host.startsWith('127.0.0.1');
  const proto = forwardedProto || (isLocal ? 'http' : 'https');
  return `${proto}://${host}/api/admin/google-sheets/callback`;
}

export function getRequestBaseUrlFromReq(req: Request): string {
  const forwardedHost = getFirstHeaderValue(req.headers['x-forwarded-host']);
  const host = forwardedHost || req.get('host');
  const forwardedProto = getFirstHeaderValue(req.headers['x-forwarded-proto']);
  return resolveAppBaseUrl(host, forwardedProto || (req.secure ? 'https' : undefined));
}

export function extractSpreadsheetId(rawIdOrUrl: string): string {
  const trimmed = (rawIdOrUrl || '').trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  return trimmed;
}

function parseGoogleApiError(errText: string, fallbackStatus: number): string {
  try {
    const parsed = JSON.parse(errText);
    const msg = parsed?.error?.message || parsed?.error_description || parsed?.message;
    if (msg) return `${msg} (HTTP ${fallbackStatus})`;
  } catch {}
  const clean = errText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return clean ? `${clean.slice(0, 180)} (HTTP ${fallbackStatus})` : `Google API returned HTTP ${fallbackStatus}`;
}

function getOAuthStateSigningKey(cfg: GoogleSheetsConfigState = inMemoryConfigState): string {
  const creds = getGoogleOAuthCredentials(cfg);
  return (process.env.GOOGLE_OAUTH_STATE_SECRET || creds.clientSecret || IN_MEMORY_STATE_SECRET).trim();
}

export function createSignedOAuthState(
  uid: string,
  cfg: GoogleSheetsConfigState = inMemoryConfigState
): string {
  const payload = {
    uid: uid || 'admin',
    ts: Date.now(),
    nonce: crypto.randomBytes(16).toString('hex')
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getOAuthStateSigningKey(cfg)).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedOAuthState(
  state: string | undefined,
  cfg: GoogleSheetsConfigState = inMemoryConfigState
): { valid: boolean; uid?: string; reason?: string } {
  if (!state || typeof state !== 'string') {
    return { valid: false, reason: 'missing_state' };
  }
  const parts = state.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'invalid_state_format' };
  }
  const [encoded, receivedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getOAuthStateSigningKey(cfg))
    .update(encoded)
    .digest('base64url');

  const recvBuf = Buffer.from(receivedSig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (recvBuf.length !== expBuf.length || !crypto.timingSafeEqual(recvBuf, expBuf)) {
    return { valid: false, reason: 'invalid_state_signature' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    const ts = Number(parsed?.ts || 0);
    if (!ts || Date.now() - ts > OAUTH_STATE_TTL_MS || ts - Date.now() > 60_000) {
      return { valid: false, reason: 'expired_state' };
    }
    return { valid: true, uid: typeof parsed?.uid === 'string' ? parsed.uid : 'admin' };
  } catch {
    return { valid: false, reason: 'malformed_state_payload' };
  }
}

export function getGoogleTokenHealth(cfg: GoogleSheetsConfigState): GoogleTokenHealth {
  const hasRefreshToken = Boolean(cfg.tokens?.refresh_token && cfg.tokens.refresh_token.trim());
  const hasAccessToken = Boolean(cfg.tokens?.access_token && cfg.tokens.access_token.trim());
  const expiry = cfg.tokens?.expiry_date && cfg.tokens.expiry_date > 0 ? cfg.tokens.expiry_date : null;

  if (!cfg.isConnected || (!hasAccessToken && !hasRefreshToken)) {
    return {
      hasRefreshToken,
      tokenExpiresAt: expiry,
      tokenStatus: 'missing',
      connectionState: 'not_connected',
      isAuthorized: false,
      needsReconnect: false
    };
  }

  if (cfg.refreshFailedInvalidGrant) {
    return {
      hasRefreshToken,
      tokenExpiresAt: expiry,
      tokenStatus: 'expired',
      connectionState: 'reauth_required',
      isAuthorized: false,
      needsReconnect: true
    };
  }

  if (!hasAccessToken) {
    return {
      hasRefreshToken,
      tokenExpiresAt: expiry,
      tokenStatus: hasRefreshToken ? 'expired' : 'missing',
      connectionState: hasRefreshToken ? 'refreshable' : 'reauth_required',
      isAuthorized: hasRefreshToken,
      needsReconnect: !hasRefreshToken
    };
  }

  if (!expiry) {
    return {
      hasRefreshToken,
      tokenExpiresAt: null,
      tokenStatus: 'valid',
      connectionState: 'connected',
      isAuthorized: true,
      needsReconnect: false
    };
  }

  const remaining = expiry - Date.now();
  if (remaining <= 0) {
    return {
      hasRefreshToken,
      tokenExpiresAt: expiry,
      tokenStatus: 'expired',
      connectionState: hasRefreshToken ? 'refreshable' : 'reauth_required',
      isAuthorized: hasRefreshToken,
      needsReconnect: !hasRefreshToken
    };
  }
  if (remaining <= TOKEN_REFRESH_BUFFER_MS) {
    return {
      hasRefreshToken,
      tokenExpiresAt: expiry,
      tokenStatus: 'expiring_soon',
      connectionState: hasRefreshToken ? 'refreshable' : 'connected',
      isAuthorized: true,
      needsReconnect: false
    };
  }
  return {
    hasRefreshToken,
    tokenExpiresAt: expiry,
    tokenStatus: 'valid',
    connectionState: 'connected',
    isAuthorized: true,
    needsReconnect: false
  };
}

let inFlightTokenRefresh: Promise<string | null> | null = null;
let inFlightRefreshKey: string | null = null;
let inFlightRefreshSeq = 0;

function applyRefreshedTokens(target: GoogleSheetsConfigState, nextTokens: GoogleSheetsTokens) {
  target.tokens = { ...nextTokens };
}

export async function refreshGoogleAccessToken(
  cfg: GoogleSheetsConfigState,
  authToken?: string,
  options: { force?: boolean } = {}
): Promise<string | null> {
  const creds = getGoogleOAuthCredentials(cfg);
  const refreshToken = (cfg.tokens?.refresh_token || inMemoryConfigState.tokens?.refresh_token || '').trim();
  if (!refreshToken || !creds.clientId || !creds.clientSecret) {
    return null;
  }

  const refreshKey = crypto.createHash('sha256').update(refreshToken).digest('hex').slice(0, 16);

  // Deduplicate simultaneous refresh calls so they never race or overwrite each other
  if (inFlightTokenRefresh && inFlightRefreshKey === refreshKey) {
    const sharedToken = await inFlightTokenRefresh;
    if (sharedToken && inMemoryConfigState.tokens) {
      applyRefreshedTokens(cfg, inMemoryConfigState.tokens);
    }
    return sharedToken;
  }

  // If another request already refreshed the access token in memory recently, reuse it
  if (
    !options.force &&
    inMemoryConfigState.tokens?.refresh_token === refreshToken &&
    inMemoryConfigState.tokens?.access_token &&
    inMemoryConfigState.tokens.access_token !== cfg.tokens?.access_token &&
    (inMemoryConfigState.tokens.expiry_date || 0) > Date.now() + TOKEN_REFRESH_BUFFER_MS
  ) {
    applyRefreshedTokens(cfg, inMemoryConfigState.tokens);
    return inMemoryConfigState.tokens.access_token;
  }

  const seq = ++inFlightRefreshSeq;
  inFlightRefreshKey = refreshKey;
  const refreshPromise = (async (): Promise<string | null> => {
    try {
      const params = new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token'
      });

      const resp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        signal: AbortSignal.timeout(8000)
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        const parsedErr = parseGoogleApiError(errText, resp.status);
        console.warn('[GoogleSheets] Refresh token request failed:', parsedErr);
        const isInvalidGrant =
          errText.includes('invalid_grant') ||
          (resp.status === 401 && /invalid|revoked|expired/i.test(errText));
        if (isInvalidGrant) {
          const authErrMsg = 'Google authorization expired or was revoked. Please click "Connect Google Sheets" to reconnect.';
          const nowIso = new Date().toISOString();
          cfg.refreshFailedInvalidGrant = true;
          cfg.lastAuthError = authErrMsg;
          cfg.lastAuthErrorAt = nowIso;
          // Preserve refresh_token & spreadsheet config; only flag re-authentication required
          await saveGoogleSheetsConfig(
            {
              ...cfg,
              refreshFailedInvalidGrant: true,
              lastAuthError: authErrMsg,
              lastAuthErrorAt: nowIso
            },
            authToken
          ).catch(() => {});
        }
        return null;
      }

      const data = (await resp.json()) as any;
      if (!data.access_token) return null;

      const newExpiry = Date.now() + (Number(data.expires_in) || 3600) * 1000;
      const baseState = inMemoryConfigState.isConnected ? inMemoryConfigState : cfg;
      const nextTokens: GoogleSheetsTokens = {
        ...(baseState.tokens || cfg.tokens || {}),
        access_token: data.access_token,
        // Preserve existing refresh_token when Google does not return a replacement
        refresh_token: data.refresh_token || refreshToken,
        expiry_date: newExpiry,
        token_type: data.token_type || cfg.tokens?.token_type || 'Bearer',
        scope: data.scope || cfg.tokens?.scope || ''
      };

      const updated: GoogleSheetsConfigState = {
        ...baseState,
        ...cfg,
        isConnected: true,
        tokens: nextTokens,
        refreshFailedInvalidGrant: false,
        lastAuthError: null,
        lastAuthErrorAt: null
      };

      applyRefreshedTokens(cfg, nextTokens);
      cfg.refreshFailedInvalidGrant = false;
      cfg.lastAuthError = null;
      cfg.lastAuthErrorAt = null;
      const saveResult = await saveGoogleSheetsConfig(updated, authToken);
      if (!saveResult.firestoreSynced && !saveResult.diskSynced) {
        console.warn('[GoogleSheets] Refreshed access token could not be persisted:', saveResult.error || 'no durable store');
      }
      return data.access_token;
    } catch (err: any) {
      console.warn('[GoogleSheets] Refresh token network error:', err?.message || err);
      return null;
    } finally {
      if (inFlightRefreshSeq === seq) {
        inFlightTokenRefresh = null;
        inFlightRefreshKey = null;
      }
    }
  })();

  inFlightTokenRefresh = refreshPromise;
  return refreshPromise;
}

export async function getOrRefreshGoogleAccessToken(
  cfg: GoogleSheetsConfigState,
  options: { overrideAccessToken?: string; authToken?: string } = {}
): Promise<string> {
  const { overrideAccessToken, authToken } = options;
  const nowMs = Date.now();
  const expiry = cfg.tokens?.expiry_date || 0;

  if (cfg.tokens?.access_token && (expiry === 0 || expiry > nowMs + TOKEN_REFRESH_BUFFER_MS)) {
    return cfg.tokens.access_token;
  }

  if (cfg.tokens?.refresh_token || inMemoryConfigState.tokens?.refresh_token) {
    const refreshed = await refreshGoogleAccessToken(cfg, authToken);
    if (refreshed) return refreshed;
  }

  if (overrideAccessToken) {
    return overrideAccessToken;
  }

  if (cfg.tokens?.access_token) {
    return cfg.tokens.access_token;
  }

  throw new GoogleSheetsHttpError(
    401,
    'Google Sheets is not connected or your authorization session expired. Please click "Connect Google Sheets".',
    'sheets_not_connected'
  );
}

export async function fetchGoogleApiWithAuth(
  url: string,
  init: RequestInit,
  cfg: GoogleSheetsConfigState,
  options: { overrideAccessToken?: string; authToken?: string } = {}
): Promise<globalThis.Response> {
  const token = await getOrRefreshGoogleAccessToken(cfg, options);

  const runFetch = (bearer: string) => {
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${bearer}`);
    return fetch(url, {
      ...init,
      headers,
      signal: init.signal || AbortSignal.timeout(15000)
    });
  };

  let resp = await runFetch(token);
  if (resp.status === 401) {
    // Force refresh using saved refresh_token first, then override token
    const refreshed = await refreshGoogleAccessToken(cfg, options.authToken, { force: true });
    if (refreshed && refreshed !== token) {
      resp = await runFetch(refreshed);
    } else if (options.overrideAccessToken && options.overrideAccessToken !== token) {
      resp = await runFetch(options.overrideAccessToken);
    }
    if (resp.status === 401 && cfg.isConnected && !options.overrideAccessToken) {
      const authErrMsg = 'Google authorization expired. Please click "Connect Google Sheets" to reconnect.';
      const nowIso = new Date().toISOString();
      cfg.lastAuthError = authErrMsg;
      cfg.lastAuthErrorAt = nowIso;
      if (!cfg.tokens?.refresh_token) {
        cfg.refreshFailedInvalidGrant = true;
      }
      await saveGoogleSheetsConfig(
        {
          ...cfg,
          lastAuthError: authErrMsg,
          lastAuthErrorAt: nowIso,
          refreshFailedInvalidGrant: cfg.refreshFailedInvalidGrant
        },
        options.authToken
      ).catch(() => {});
    }
  }
  return resp;
}

// =========================================================================
// ROW FORMATTING (24 COLUMNS — UNCHANGED FOR ACTIVEPIECES COMPATIBILITY)
// =========================================================================
export function formatSubscriberSheetRow(rawSub: any, baseUrl = resolveAppBaseUrl()): string[] {
  const sub = sanitizeSubscriberForPersistence(rawSub, baseUrl);
  const cats = Array.isArray(sub.categories) ? sub.categories : [];
  const has = (re: RegExp) => (cats.some((c: string) => re.test(c)) ? 'Yes' : 'No');
  const regs = Array.isArray(sub.regions) && sub.regions.length > 0 ? sub.regions.join('; ') : 'All Ghana';
  const fmtDate = (val?: string | null) => {
    if (!val) return '';
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().replace('T', ' ').substring(0, 19);
  };
  const statusLabel = isSubscriberActive(sub) ? 'Active' : 'Unsubscribed';

  return [
    sub.id || '',
    sub.email || '',
    statusLabel,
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
    fmtDate(sub.createdAt),
    fmtDate(sub.updatedAt),
    sub.unsubscribeUrl || buildUnsubscribeUrl(baseUrl, sub.unsubscribeToken),
    sub.consentGiven !== false ? 'Yes' : 'No',
    fmtDate(sub.consentTimestamp),
    fmtDate(sub.unsubscribedAt)
  ];
}

// =========================================================================
// GOOGLE DRIVE & SHEETS API OPERATIONS
// =========================================================================
export async function listUserSpreadsheets(
  cfg: GoogleSheetsConfigState,
  options: { overrideAccessToken?: string; authToken?: string } = {}
): Promise<{ spreadsheets: SpreadsheetSummary[]; scopeLimited: boolean; note?: string }> {
  const query = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
  const fields = encodeURIComponent('files(id,name,webViewLink,modifiedTime)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=50`;

  const resp = await fetchGoogleApiWithAuth(url, { method: 'GET' }, cfg, options);

  if (resp.status === 401) {
    throw new GoogleSheetsHttpError(
      401,
      'Google authorization expired. Please click "Connect Google Sheets" to reconnect.',
      'google_auth_expired'
    );
  }

  if (resp.status === 403) {
    const errText = await resp.text().catch(() => '');
    return {
      spreadsheets: [],
      scopeLimited: true,
      note: parseGoogleApiError(errText, 403)
    };
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new GoogleSheetsHttpError(
      400,
      `Could not list spreadsheets from Google Drive: ${parseGoogleApiError(errText, resp.status)}`,
      'drive_list_failed'
    );
  }

  const data = (await resp.json()) as any;
  const files = Array.isArray(data.files) ? data.files : [];
  const spreadsheets: SpreadsheetSummary[] = files.map((f: any) => ({
    id: f.id,
    name: f.name || 'Untitled Spreadsheet',
    url: f.webViewLink || `https://docs.google.com/spreadsheets/d/${f.id}`,
    modifiedTime: f.modifiedTime || undefined
  }));

  return { spreadsheets, scopeLimited: false };
}

export async function getSpreadsheetMetadata(
  spreadsheetIdOrUrl: string,
  cfg: GoogleSheetsConfigState,
  options: { overrideAccessToken?: string; authToken?: string } = {}
): Promise<{
  spreadsheetId: string;
  spreadsheetName: string;
  spreadsheetUrl: string;
  sheets: WorksheetTabInfo[];
}> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  if (!spreadsheetId) {
    throw new GoogleSheetsHttpError(400, 'Spreadsheet ID or URL is required.', 'missing_spreadsheet_id');
  }

  const fields = encodeURIComponent('spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(sheetId,title,index)');
  const resp = await fetchGoogleApiWithAuth(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=${fields}`,
    { method: 'GET' },
    cfg,
    options
  );

  if (resp.status === 401) {
    throw new GoogleSheetsHttpError(
      401,
      'Google authorization expired. Please click "Connect Google Sheets" to reconnect.',
      'google_auth_expired'
    );
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new GoogleSheetsHttpError(
      400,
      `Could not access Google Spreadsheet: ${parseGoogleApiError(errText, resp.status)}. Ensure the connected Google account has edit permissions.`,
      'spreadsheet_access_denied'
    );
  }

  const meta = (await resp.json()) as any;
  const sheets: WorksheetTabInfo[] = Array.isArray(meta.sheets)
    ? meta.sheets.map((s: any, idx: number) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || 'Sheet1',
        index: s.properties?.index ?? idx
      }))
    : [];

  return {
    spreadsheetId: meta.spreadsheetId || spreadsheetId,
    spreadsheetName: meta.properties?.title || 'Connected Spreadsheet',
    spreadsheetUrl: meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
    sheets
  };
}

export async function ensureWorksheetTab(
  spreadsheetId: string,
  desiredTabTitle: string | undefined,
  cfg: GoogleSheetsConfigState,
  options: { overrideAccessToken?: string; authToken?: string } = {}
): Promise<{
  spreadsheetName: string;
  spreadsheetUrl: string;
  sheetName: string;
  availableSheets: string[];
  createdTab: boolean;
}> {
  const meta = await getSpreadsheetMetadata(spreadsheetId, cfg, options);
  const availableSheets = meta.sheets.map((s) => s.title);
  const cleanDesired = (desiredTabTitle || '').trim();

  if (!cleanDesired) {
    const chosen = availableSheets.includes('Email Subscribers')
      ? 'Email Subscribers'
      : availableSheets[0] || 'Sheet1';
    return {
      spreadsheetName: meta.spreadsheetName,
      spreadsheetUrl: meta.spreadsheetUrl,
      sheetName: chosen,
      availableSheets,
      createdTab: false
    };
  }

  const existingMatch = availableSheets.find((t) => t === cleanDesired);
  if (existingMatch) {
    return {
      spreadsheetName: meta.spreadsheetName,
      spreadsheetUrl: meta.spreadsheetUrl,
      sheetName: existingMatch,
      availableSheets,
      createdTab: false
    };
  }

  // Create the requested worksheet tab so subsequent sync/read calls succeed cleanly
  const addResp = await fetchGoogleApiWithAuth(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(meta.spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: cleanDesired,
                gridProperties: { frozenRowCount: 1 }
              }
            }
          }
        ]
      })
    },
    cfg,
    options
  );

  if (!addResp.ok) {
    const errText = await addResp.text().catch(() => '');
    throw new GoogleSheetsHttpError(
      400,
      `Could not create worksheet tab "${cleanDesired}": ${parseGoogleApiError(errText, addResp.status)}`,
      'create_tab_failed'
    );
  }

  return {
    spreadsheetName: meta.spreadsheetName,
    spreadsheetUrl: meta.spreadsheetUrl,
    sheetName: cleanDesired,
    availableSheets: [...availableSheets, cleanDesired],
    createdTab: true
  };
}

export async function createStructuredSpreadsheet(
  customTitle: string,
  tabName = 'Email Subscribers',
  cfg: GoogleSheetsConfigState,
  options: { overrideAccessToken?: string; authToken?: string } = {}
): Promise<{
  spreadsheetId: string;
  spreadsheetName: string;
  sheetName: string;
  spreadsheetUrl: string;
}> {
  const title = (customTitle || 'Opportunity Ghana - Email Subscribers').trim();
  const sheetTitle = (tabName || 'Email Subscribers').trim();

  const createResp = await fetchGoogleApiWithAuth(
    'https://sheets.googleapis.com/v4/spreadsheets',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        properties: { title },
        sheets: [
          {
            properties: {
              title: sheetTitle,
              gridProperties: { frozenRowCount: 1 }
            }
          }
        ]
      })
    },
    cfg,
    options
  );

  if (!createResp.ok) {
    const errText = await createResp.text().catch(() => '');
    throw new GoogleSheetsHttpError(
      createResp.status === 401 ? 401 : 400,
      `Failed to create spreadsheet: ${parseGoogleApiError(errText, createResp.status)}`,
      'create_spreadsheet_failed'
    );
  }

  const createdData = (await createResp.json()) as any;
  const spreadsheetId = createdData.spreadsheetId;
  const spreadsheetUrl = createdData.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;

  const rangeA1 = `${escapeSheetRangeTab(sheetTitle)}!A1:X1`;
  const headerResp = await fetchGoogleApiWithAuth(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(rangeA1)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        range: rangeA1,
        majorDimension: 'ROWS',
        values: [GOOGLE_SHEETS_HEADERS]
      })
    },
    cfg,
    options
  );

  if (!headerResp.ok) {
    const errText = await headerResp.text().catch(() => '');
    throw new GoogleSheetsHttpError(
      400,
      `Spreadsheet created, but writing headers failed: ${parseGoogleApiError(errText, headerResp.status)}`,
      'write_headers_failed'
    );
  }

  // Apply Ghana green header styling (best-effort)
  try {
    const sheetId = createdData.sheets?.[0]?.properties?.sheetId ?? 0;
    await fetchGoogleApiWithAuth(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: [
            {
              repeatCell: {
                range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0, green: 0.42, blue: 0.25 },
                    textFormat: {
                      foregroundColor: { red: 1, green: 1, blue: 1 },
                      bold: true,
                      fontSize: 10
                    },
                    horizontalAlignment: 'LEFT'
                  }
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)'
              }
            },
            {
              autoResizeDimensions: {
                dimensions: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 24 }
              }
            }
          ]
        })
      },
      cfg,
      options
    );
  } catch (fmtErr: any) {
    console.warn('[GoogleSheets] Header styling note:', fmtErr?.message || fmtErr);
  }

  return { spreadsheetId, spreadsheetName: title, sheetName: sheetTitle, spreadsheetUrl };
}

function escapeSheetRangeTab(sheetName: string): string {
  return `'${sheetName.replace(/'/g, "''")}'`;
}

export async function syncSubscribersToSheet(
  cfg: GoogleSheetsConfigState,
  options: { overrideAccessToken?: string; authToken?: string; baseUrl?: string } = {}
): Promise<{
  totalSubscribers: number;
  addedCount: number;
  updatedCount: number;
  lastSyncAt: string;
  spreadsheetUrl: string;
  sheetName: string;
}> {
  if (!cfg.spreadsheetId) {
    throw new GoogleSheetsHttpError(
      400,
      'No spreadsheet selected. Please create or select a destination spreadsheet first.',
      'missing_spreadsheet'
    );
  }

  const baseUrl = options.baseUrl || resolveAppBaseUrl();
  await alertsStore.hydrateFromFirestore(options.authToken, baseUrl);
  const subscribers = alertsStore.getAllCached().map((s) => sanitizeSubscriberForPersistence(s, baseUrl));

  // Ensure worksheet tab exists before reading/writing
  const tabCheck = await ensureWorksheetTab(cfg.spreadsheetId, cfg.sheetName || 'Email Subscribers', cfg, options);
  const sheetName = tabCheck.sheetName;
  const escapedTab = escapeSheetRangeTab(sheetName);

  const getResp = await fetchGoogleApiWithAuth(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A:X`)}`,
    { method: 'GET' },
    cfg,
    options
  );

  if (!getResp.ok) {
    const errText = await getResp.text().catch(() => '');
    throw new GoogleSheetsHttpError(
      getResp.status === 401 ? 401 : 400,
      `Failed to read spreadsheet "${tabCheck.spreadsheetName}": ${parseGoogleApiError(errText, getResp.status)}`,
      'sheet_read_failed'
    );
  }

  const sheetData = (await getResp.json()) as any;
  let existingRows: string[][] = Array.isArray(sheetData.values) ? sheetData.values : [];

  // Ensure 24-column headers exist on Row 1
  if (existingRows.length === 0 || (existingRows[0] && existingRows[0].length < GOOGLE_SHEETS_HEADERS.length)) {
    const putHeaderResp = await fetchGoogleApiWithAuth(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A1:X1`)}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          range: `${escapedTab}!A1:X1`,
          majorDimension: 'ROWS',
          values: [GOOGLE_SHEETS_HEADERS]
        })
      },
      cfg,
      options
    );
    if (!putHeaderResp.ok) {
      const errText = await putHeaderResp.text().catch(() => '');
      throw new GoogleSheetsHttpError(
        400,
        `Failed to write header row to sheet: ${parseGoogleApiError(errText, putHeaderResp.status)}`,
        'sheet_header_write_failed'
      );
    }
    if (existingRows.length === 0) {
      existingRows = [GOOGLE_SHEETS_HEADERS];
    } else {
      existingRows[0] = GOOGLE_SHEETS_HEADERS;
    }
  }

  const existingRowIndexByEmail = new Map<string, number>();
  const existingRowIndexById = new Map<string, number>();

  for (let i = 1; i < existingRows.length; i++) {
    const row = existingRows[i] || [];
    const rowId = (row[0] || '').trim();
    const rowEmail = normalizeAlertEmail(row[1] || '');
    const sheetRowNum = i + 1;
    if (rowId) existingRowIndexById.set(rowId, sheetRowNum);
    if (rowEmail) existingRowIndexByEmail.set(rowEmail, sheetRowNum);
  }

  const batchUpdates: { range: string; values: string[][] }[] = [];
  const rowsToAppend: string[][] = [];
  let updatedCount = 0;
  let addedCount = 0;

  for (const sub of subscribers) {
    const emailKey = normalizeAlertEmail(sub.email);
    const targetRowNum = existingRowIndexByEmail.get(emailKey) || existingRowIndexById.get(sub.id);
    const rowValues = formatSubscriberSheetRow(sub, baseUrl);

    if (targetRowNum) {
      batchUpdates.push({
        range: `${escapedTab}!A${targetRowNum}:X${targetRowNum}`,
        values: [rowValues]
      });
      updatedCount++;
    } else {
      rowsToAppend.push(rowValues);
      addedCount++;
    }
  }

  if (batchUpdates.length > 0) {
    const chunkSize = 200;
    for (let i = 0; i < batchUpdates.length; i += chunkSize) {
      const chunk = batchUpdates.slice(i, i + chunkSize);
      const batchResp = await fetchGoogleApiWithAuth(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values:batchUpdate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data: chunk
          })
        },
        cfg,
        options
      );
      if (!batchResp.ok) {
        const errText = await batchResp.text().catch(() => '');
        throw new GoogleSheetsHttpError(
          400,
          `Failed updating subscriber rows in Google Sheets: ${parseGoogleApiError(errText, batchResp.status)}`,
          'sheet_batch_update_failed'
        );
      }
    }
  }

  if (rowsToAppend.length > 0) {
    const appendResp = await fetchGoogleApiWithAuth(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A:X`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          range: `${escapedTab}!A:X`,
          majorDimension: 'ROWS',
          values: rowsToAppend
        })
      },
      cfg,
      options
    );
    if (!appendResp.ok) {
      const errText = await appendResp.text().catch(() => '');
      throw new GoogleSheetsHttpError(
        400,
        `Failed appending subscriber rows to Google Sheets: ${parseGoogleApiError(errText, appendResp.status)}`,
        'sheet_append_failed'
      );
    }
  }

  const now = new Date().toISOString();
  const spreadsheetUrl = tabCheck.spreadsheetUrl || cfg.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${cfg.spreadsheetId}`;

  await saveGoogleSheetsConfig(
    {
      ...cfg,
      spreadsheetName: tabCheck.spreadsheetName || cfg.spreadsheetName,
      sheetName,
      spreadsheetUrl,
      lastSyncAt: now,
      lastSyncCount: subscribers.length,
      lastSyncStatus: 'success',
      lastSyncError: null
    },
    options.authToken
  );

  return {
    totalSubscribers: subscribers.length,
    addedCount,
    updatedCount,
    lastSyncAt: now,
    spreadsheetUrl,
    sheetName
  };
}

export async function autoSyncSubscriberToGoogleSheet(
  sub: any,
  options: { authToken?: string; baseUrl?: string } = {}
): Promise<void> {
  const cfg = await loadGoogleSheetsConfig(options.authToken);
  if (!cfg.isConnected || !cfg.spreadsheetId) {
    return;
  }

  try {
    const sheetName = cfg.sheetName || 'Email Subscribers';
    const escapedTab = escapeSheetRangeTab(sheetName);
    const getResp = await fetchGoogleApiWithAuth(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A:B`)}`,
      { method: 'GET' },
      cfg,
      options
    );

    if (!getResp.ok) {
      return;
    }

    const data = (await getResp.json()) as any;
    const existingRows: string[][] = Array.isArray(data.values) ? data.values : [];
    const baseUrl = options.baseUrl || resolveAppBaseUrl();
    const rowValues = formatSubscriberSheetRow(sub, baseUrl);
    const subEmail = normalizeAlertEmail(sub.email);
    let targetRowIndex = -1;

    for (let i = 1; i < existingRows.length; i++) {
      const rowId = (existingRows[i]?.[0] || '').trim();
      const rowEmail = normalizeAlertEmail(existingRows[i]?.[1] || '');
      if (rowId === sub.id || (subEmail && rowEmail === subEmail)) {
        targetRowIndex = i + 1;
        break;
      }
    }

    if (targetRowIndex > 0) {
      const putResp = await fetchGoogleApiWithAuth(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A${targetRowIndex}:X${targetRowIndex}`)}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            range: `${escapedTab}!A${targetRowIndex}:X${targetRowIndex}`,
            majorDimension: 'ROWS',
            values: [rowValues]
          })
        },
        cfg,
        options
      );
      if (!putResp.ok) {
        const errText = await putResp.text().catch(() => '');
        console.warn('[GoogleSheets AutoSync] Row update warning:', parseGoogleApiError(errText, putResp.status));
        return;
      }
    } else {
      if (existingRows.length === 0) {
        await fetchGoogleApiWithAuth(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A1:X1`)}?valueInputOption=USER_ENTERED`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              range: `${escapedTab}!A1:X1`,
              majorDimension: 'ROWS',
              values: [GOOGLE_SHEETS_HEADERS]
            })
          },
          cfg,
          options
        );
      }
      const appendResp = await fetchGoogleApiWithAuth(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A:X`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            range: `${escapedTab}!A:X`,
            majorDimension: 'ROWS',
            values: [rowValues]
          })
        },
        cfg,
        options
      );
      if (!appendResp.ok) {
        const errText = await appendResp.text().catch(() => '');
        console.warn('[GoogleSheets AutoSync] Append warning:', parseGoogleApiError(errText, appendResp.status));
        return;
      }
    }

    await saveGoogleSheetsConfig(
      {
        ...cfg,
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: 'success',
        lastSyncError: null
      },
      options.authToken
    );
  } catch (err: any) {
    console.warn('[GoogleSheets AutoSync] Notice while auto-syncing subscriber:', err?.message || err);
  }
}
