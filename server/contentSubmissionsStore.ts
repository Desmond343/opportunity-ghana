import fs from 'fs';
import path from 'path';
import { adminDb, isInitialized } from './firebaseAdmin.ts';

export const SUBMISSION_MANUAL_VERSION = '1.0';

export const CONTENT_SUBMISSION_TYPES = ['opportunity', 'resource', 'skill'] as const;
export type ContentSubmissionType = (typeof CONTENT_SUBMISSION_TYPES)[number];

export const CONTENT_SUBMISSION_STATUSES = [
  'pending',
  'under_review',
  'approved',
  'rejected',
  'changes_requested',
  'resubmitted'
] as const;
export type ContentSubmissionStatus = (typeof CONTENT_SUBMISSION_STATUSES)[number];

export const CONTENT_SKILL_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type ContentSkillLevel = (typeof CONTENT_SKILL_LEVELS)[number];

export interface ContentSubmissionRecord {
  id: string;
  contentType: ContentSubmissionType;
  title: string;
  category: string;
  description: string;
  primaryUrl?: string;
  sourceUrl?: string;

  // Opportunity fields
  organizationName?: string;
  eligibilityRequirements?: string;
  location?: string;
  deadline?: string;
  fundingType?: string;
  fundingAmount?: string;
  applicationUrl?: string;
  contactInfo?: string;

  // Resource fields
  intendedAudience?: string;
  subjectOrTopic?: string;
  accessUrl?: string;
  originalSource?: string;

  // Skill fields
  learningOutcomes?: string;
  learningLevel?: ContentSkillLevel;
  relatedLearningResources?: string;

  // Shared optional info & preserved media metadata
  additionalInfo?: string;
  imageUrl?: string;
  imageStorageKey?: string;
  imageFileName?: string;
  imageUploadedAt?: string;
  pendingImageKey?: string;

  // Manual acknowledgement
  manualAcknowledged: boolean;
  manualVersion: string;
  acknowledgedAt: string;

  // Contributor metadata
  contributorId?: string;
  contributorEmail?: string;
  contributorName?: string;

  // Review workflow
  status: ContentSubmissionStatus;
  adminNotes: string;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  publishedEntityId?: string;
  publishedEntitySlug?: string;
  publishedAt?: string;

  // Correction request & resubmission tracking
  correctionInstructions?: string;
  correctionRequestedAt?: string;
  correctionRequestedBy?: string;
  correctionFields?: string[];
  correctionRequestCount?: number;
  resubmittedAt?: string;
  resubmissionCount?: number;
  lastModifiedAt?: string;
  originalData?: Record<string, any>;
  previousSubmissionData?: Record<string, any>;
  submissionHistory?: Array<{
    event: string;
    timestamp: string;
    actor?: string;
    note?: string;
    changedFields?: string[];
  }>;

  // Notification delivery status (safe metadata for admins)
  lastNotificationEvent?: string;
  lastNotificationStatus?: 'sent' | 'skipped' | 'failed';
  lastNotificationAt?: string;
  lastNotificationError?: string;

  submittedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContentSubmissionMetrics {
  total: number;
  pending: number;
  under_review: number;
  resubmitted: number;
  approved: number;
  rejected: number;
  changes_requested: number;
  byType: {
    opportunity: number;
    resource: number;
    skill: number;
  };
  pendingByType: {
    opportunity: number;
    resource: number;
    skill: number;
  };
}

const COLLECTION = 'content_submissions';

const STRING_FIELDS: Array<keyof ContentSubmissionRecord> = [
  'id',
  'contentType',
  'title',
  'category',
  'description',
  'primaryUrl',
  'sourceUrl',
  'organizationName',
  'eligibilityRequirements',
  'location',
  'deadline',
  'fundingType',
  'fundingAmount',
  'applicationUrl',
  'contactInfo',
  'intendedAudience',
  'subjectOrTopic',
  'accessUrl',
  'originalSource',
  'learningOutcomes',
  'learningLevel',
  'relatedLearningResources',
  'additionalInfo',
  'imageUrl',
  'imageStorageKey',
  'imageFileName',
  'imageUploadedAt',
  'pendingImageKey',
  'manualVersion',
  'acknowledgedAt',
  'contributorId',
  'contributorEmail',
  'contributorName',
  'status',
  'adminNotes',
  'rejectionReason',
  'reviewedBy',
  'reviewedAt',
  'publishedEntityId',
  'publishedEntitySlug',
  'publishedAt',
  'correctionInstructions',
  'correctionRequestedAt',
  'correctionRequestedBy',
  'resubmittedAt',
  'lastModifiedAt',
  'lastNotificationEvent',
  'lastNotificationStatus',
  'lastNotificationAt',
  'lastNotificationError',
  'submittedAt',
  'createdAt',
  'updatedAt'
];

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

function getFirestoreBaseRestUrl(): string {
  const { projectId, databaseId } = readAppletConfig();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
}

function toFirestoreValue(val: unknown): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val as Record<string, any>)) {
      if (v === undefined) continue;
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(record: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v === undefined || v === null) continue;
    fields[k] = toFirestoreValue(v);
  }
  return fields;
}

function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values.map(fromFirestoreValue)
      : [];
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function normalizeRecord(raw: Record<string, any>, fallbackId: string, fallbackTime?: string): ContentSubmissionRecord | null {
  const id = String(raw.id || fallbackId || '').trim();
  const title = String(raw.title || '').trim();
  if (!id || !title) return null;

  const contentType = CONTENT_SUBMISSION_TYPES.includes(raw.contentType)
    ? (raw.contentType as ContentSubmissionType)
    : 'opportunity';
  const status = CONTENT_SUBMISSION_STATUSES.includes(raw.status)
    ? (raw.status as ContentSubmissionStatus)
    : 'pending';
  const createdAt = String(raw.createdAt || fallbackTime || new Date().toISOString());

  const rec: ContentSubmissionRecord = {
    id,
    contentType,
    title,
    category: String(raw.category || ''),
    description: String(raw.description || ''),
    manualAcknowledged: Boolean(raw.manualAcknowledged),
    manualVersion: String(raw.manualVersion || SUBMISSION_MANUAL_VERSION),
    acknowledgedAt: String(raw.acknowledgedAt || createdAt),
    status,
    adminNotes: typeof raw.adminNotes === 'string' ? raw.adminNotes : '',
    submittedAt: String(raw.submittedAt || createdAt),
    createdAt,
    updatedAt: String(raw.updatedAt || createdAt)
  };

  for (const key of STRING_FIELDS) {
    if (key in rec) continue;
    const val = raw[key];
    if (typeof val === 'string' && val.length > 0) {
      (rec as any)[key] = val;
    }
  }

  if (Array.isArray(raw.correctionFields)) {
    rec.correctionFields = raw.correctionFields
      .filter((f: unknown): f is string => typeof f === 'string' && f.trim().length > 0)
      .slice(0, 20);
  }
  if (typeof raw.correctionRequestCount === 'number' && Number.isFinite(raw.correctionRequestCount)) {
    rec.correctionRequestCount = Math.max(0, Math.floor(raw.correctionRequestCount));
  }
  if (typeof raw.resubmissionCount === 'number' && Number.isFinite(raw.resubmissionCount)) {
    rec.resubmissionCount = Math.max(0, Math.floor(raw.resubmissionCount));
  }
  if (raw.originalData && typeof raw.originalData === 'object' && !Array.isArray(raw.originalData)) {
    rec.originalData = raw.originalData;
  }
  if (raw.previousSubmissionData && typeof raw.previousSubmissionData === 'object' && !Array.isArray(raw.previousSubmissionData)) {
    rec.previousSubmissionData = raw.previousSubmissionData;
  }
  if (Array.isArray(raw.submissionHistory)) {
    rec.submissionHistory = raw.submissionHistory
      .filter((entry: any) => entry && typeof entry === 'object' && typeof entry.event === 'string' && typeof entry.timestamp === 'string')
      .slice(-30);
  }

  if (rec.learningLevel && !CONTENT_SKILL_LEVELS.includes(rec.learningLevel)) {
    delete rec.learningLevel;
  }

  return rec;
}

function fromFirestoreDoc(doc: any): ContentSubmissionRecord | null {
  if (!doc || !doc.fields || typeof doc.name !== 'string') return null;
  const parsed: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    parsed[k] = fromFirestoreValue(v);
  }
  const docId = doc.name.split('/').pop() || parsed.id;
  return normalizeRecord(parsed, docId, doc.createTime);
}

function parseFsError(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed?.error?.message) {
      return `${parsed.error.status ? `${parsed.error.status}: ` : ''}${parsed.error.message}`;
    }
  } catch {}
  return `Firestore HTTP ${status}`;
}

export function stripEmptyFields<T extends Record<string, any>>(record: T): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' && v === '' && k !== 'adminNotes') continue;
    out[k] = v;
  }
  return out;
}

export function computeContentSubmissionMetrics(items: ContentSubmissionRecord[]): ContentSubmissionMetrics {
  const metrics: ContentSubmissionMetrics = {
    total: items.length,
    pending: 0,
    under_review: 0,
    resubmitted: 0,
    approved: 0,
    rejected: 0,
    changes_requested: 0,
    byType: { opportunity: 0, resource: 0, skill: 0 },
    pendingByType: { opportunity: 0, resource: 0, skill: 0 }
  };

  for (const item of items) {
    if (item.contentType in metrics.byType) {
      metrics.byType[item.contentType]++;
    }
    if (item.status === 'pending') {
      metrics.pending++;
      if (item.contentType in metrics.pendingByType) {
        metrics.pendingByType[item.contentType]++;
      }
    } else if (item.status === 'under_review') {
      metrics.under_review++;
    } else if (item.status === 'resubmitted') {
      metrics.resubmitted++;
    } else if (item.status === 'approved') {
      metrics.approved++;
    } else if (item.status === 'rejected') {
      metrics.rejected++;
    } else if (item.status === 'changes_requested') {
      metrics.changes_requested++;
    }
  }

  return metrics;
}

export function normalizeUrlForDuplicateCheck(raw?: string): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    return `${host}${pathname}`;
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, '');
  }
}

export function normalizeTitleForDuplicateCheck(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks for duplicate pending/approved submissions in Firestore when Admin SDK is credentialed.
 */
export async function checkDuplicateSubmissionInFirestore(
  contentType: ContentSubmissionType,
  title: string,
  primaryUrl?: string
): Promise<{ isDuplicate: boolean; existingId?: string }> {
  if (!adminDb || !isInitialized) {
    return { isDuplicate: false };
  }

  const normTitle = normalizeTitleForDuplicateCheck(title);
  const normUrl = normalizeUrlForDuplicateCheck(primaryUrl);

  try {
    const snap = await adminDb
      .collection(COLLECTION)
      .where('contentType', '==', contentType)
      .limit(300)
      .get();

    for (const doc of snap.docs) {
      const data = doc.data() || {};
      if (data.status === 'rejected') continue;

      const existingTitle = normalizeTitleForDuplicateCheck(String(data.title || ''));
      if (normTitle && existingTitle && existingTitle === normTitle) {
        return { isDuplicate: true, existingId: String(data.id || doc.id) };
      }

      if (normUrl) {
        const existingUrl = normalizeUrlForDuplicateCheck(
          String(data.primaryUrl || data.applicationUrl || data.accessUrl || '')
        );
        if (existingUrl && existingUrl === normUrl) {
          return { isDuplicate: true, existingId: String(data.id || doc.id) };
        }
      }
    }
  } catch (err: any) {
    console.warn('[ContentSubmissionsStore] Duplicate check warning:', err?.message || err);
  }

  return { isDuplicate: false };
}

export type ContentSubmissionWriteErrorCode =
  | 'permission_denied'
  | 'config_missing'
  | 'network_error'
  | 'firestore_error';

export async function createContentSubmissionInFirestore(
  record: ContentSubmissionRecord,
  authToken?: string
): Promise<{
  ok: boolean;
  driver: string;
  error?: string;
  errorCode?: ContentSubmissionWriteErrorCode;
  httpStatus?: number;
}> {
  if (!record.contributorId || typeof record.contributorId !== 'string' || !record.contributorId.trim()) {
    return {
      ok: false,
      driver: 'none',
      error: 'Authenticated contributor UID is required to create a submission.',
      errorCode: 'permission_denied',
      httpStatus: 401
    };
  }

  const cleanRecord = stripEmptyFields({
    ...record,
    contributorId: record.contributorId.trim(),
    status: 'pending',
    adminNotes: ''
  });
  // Never persist review, publishing, correction, resubmission, or notification metadata during creation
  delete cleanRecord.rejectionReason;
  delete cleanRecord.reviewedBy;
  delete cleanRecord.reviewedAt;
  delete cleanRecord.publishedEntityId;
  delete cleanRecord.publishedEntitySlug;
  delete cleanRecord.publishedAt;
  delete cleanRecord.correctionInstructions;
  delete cleanRecord.correctionRequestedAt;
  delete cleanRecord.correctionRequestedBy;
  delete cleanRecord.correctionFields;
  delete cleanRecord.correctionRequestCount;
  delete cleanRecord.resubmittedAt;
  delete cleanRecord.resubmissionCount;
  delete cleanRecord.originalData;
  delete cleanRecord.previousSubmissionData;
  delete cleanRecord.lastNotificationEvent;
  delete cleanRecord.lastNotificationStatus;
  delete cleanRecord.lastNotificationAt;
  delete cleanRecord.lastNotificationError;

  // 1. Credentialed Firebase Admin SDK
  if (adminDb && isInitialized) {
    try {
      await adminDb.collection(COLLECTION).doc(record.id).set(cleanRecord);
      return { ok: true, driver: 'admin-sdk' };
    } catch (err: any) {
      const msg = err?.message || 'Admin SDK write failed';
      const isPerm = String(err?.code || msg).toLowerCase().includes('permission');
      console.warn('[ContentSubmissionsStore] Admin SDK create error:', {
        collection: COLLECTION,
        contentType: record.contentType,
        code: isPerm ? 'permission_denied' : 'firestore_error',
        message: msg
      });
      return {
        ok: false,
        driver: 'admin-sdk',
        error: msg,
        errorCode: isPerm ? 'permission_denied' : 'firestore_error'
      };
    }
  }

  // 2. Firestore REST API strictly using verified user Bearer token (no public unauthenticated writes)
  const { projectId, databaseId } = readAppletConfig();
  const restBase = getFirestoreBaseRestUrl();
  const payload = toFirestoreFields(cleanRecord);
  const authMode = 'firebase-user-token';

  if (!authToken) {
    return {
      ok: false,
      driver: 'none',
      error: 'Authentication token is required to create a submission.',
      errorCode: 'permission_denied',
      httpStatus: 401
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${authToken}`
  };
  const url = `${restBase}/${COLLECTION}?documentId=${encodeURIComponent(record.id)}`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ fields: payload }),
      signal: AbortSignal.timeout(8000)
    });
    if (resp.ok) {
      return { ok: true, driver: authToken ? 'firestore-rest-auth' : 'firestore-rest-public' };
    }
    const errText = await resp.text().catch(() => '');
    const msg = parseFsError(errText, resp.status);
    const errorCode: ContentSubmissionWriteErrorCode =
      resp.status === 403 ? 'permission_denied' : 'firestore_error';

    const fieldKeys = Object.keys(cleanRecord);
    console.warn('[ContentSubmissionsStore] Firestore REST create failed:', {
      projectId,
      databaseId,
      collection: COLLECTION,
      docId: record.id,
      contentType: record.contentType,
      authMode,
      status: resp.status,
      fieldCount: fieldKeys.length,
      fieldKeys,
      hasPendingImageKey: Boolean(cleanRecord.pendingImageKey),
      hasImageStorageKey: Boolean(cleanRecord.imageStorageKey),
      error: msg,
      ...(resp.status === 403
        ? {
            hint: 'HTTP 403 PERMISSION_DENIED occurs when firestore.rules are outdated, a field validation rule rejects the payload, or rule evaluation exceeds Firestore complexity limits.'
          }
        : {})
    });
    return { ok: false, driver: 'firestore-rest', error: msg, errorCode, httpStatus: resp.status };
  } catch (err: any) {
    const msg = err?.message || 'Failed to reach Firestore';
    console.warn('[ContentSubmissionsStore] Firestore REST create exception:', {
      projectId,
      databaseId,
      collection: COLLECTION,
      contentType: record.contentType,
      authMode,
      error: msg
    });
    return { ok: false, driver: 'firestore-rest', error: msg, errorCode: 'network_error' };
  }
}

export async function listContentSubmissionsFromFirestore(
  adminToken?: string
): Promise<{ ok: boolean; items: ContentSubmissionRecord[]; error?: string }> {
  // 1. Credentialed Firebase Admin SDK
  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb
        .collection(COLLECTION)
        .orderBy('createdAt', 'desc')
        .limit(500)
        .get();
      const items: ContentSubmissionRecord[] = [];
      for (const doc of snap.docs) {
        const rec = normalizeRecord(doc.data() || {}, doc.id);
        if (rec) items.push(rec);
      }
      return { ok: true, items };
    } catch (err: any) {
      console.warn('[ContentSubmissionsStore] Admin SDK list error:', err?.message || err);
      return { ok: false, items: [], error: err?.message || 'Failed to load content submissions' };
    }
  }

  // 2. Firestore REST API using verified admin Bearer token
  if (!adminToken) {
    return { ok: false, items: [], error: 'Admin authorization token required.' };
  }

  try {
    const items: ContentSubmissionRecord[] = [];
    let pageToken = '';
    let safety = 0;
    do {
      const qs = new URLSearchParams({ pageSize: '300' });
      if (pageToken) qs.set('pageToken', pageToken);
      const resp = await fetch(`${getFirestoreBaseRestUrl()}/${COLLECTION}?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        signal: AbortSignal.timeout(8000)
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        return { ok: false, items: [], error: parseFsError(errText, resp.status) };
      }
      const json = (await resp.json()) as any;
      if (Array.isArray(json.documents)) {
        for (const rawDoc of json.documents) {
          const parsed = fromFirestoreDoc(rawDoc);
          if (parsed) items.push(parsed);
        }
      }
      pageToken = json.nextPageToken || '';
      safety++;
    } while (pageToken && safety < 5);

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return { ok: true, items };
  } catch (err: any) {
    return { ok: false, items: [], error: err?.message || 'Failed to reach Firestore' };
  }
}

export async function getContentSubmissionByIdFromFirestore(
  id: string,
  adminToken?: string
): Promise<{ ok: boolean; item: ContentSubmissionRecord | null; error?: string }> {
  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb.collection(COLLECTION).doc(id).get();
      if (!snap.exists) return { ok: true, item: null };
      return { ok: true, item: normalizeRecord(snap.data() || {}, snap.id) };
    } catch (err: any) {
      return { ok: false, item: null, error: err?.message || 'Admin SDK get failed' };
    }
  }

  if (!adminToken) {
    return { ok: false, item: null, error: 'Admin authorization token required.' };
  }

  try {
    const resp = await fetch(`${getFirestoreBaseRestUrl()}/${COLLECTION}/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      signal: AbortSignal.timeout(8000)
    });
    if (resp.status === 404) return { ok: true, item: null };
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, item: null, error: parseFsError(errText, resp.status) };
    }
    const rawDoc = await resp.json();
    return { ok: true, item: fromFirestoreDoc(rawDoc) };
  } catch (err: any) {
    return { ok: false, item: null, error: err?.message || 'Failed to fetch content submission' };
  }
}

/**
 * Lists community content submissions owned strictly by the verified contributor UID.
 * Sorts newest-first in memory so no Firestore composite index is required.
 */
export async function listUserContentSubmissionsFromFirestore(
  userId: string,
  authToken?: string
): Promise<{ ok: boolean; items: ContentSubmissionRecord[]; error?: string }> {
  if (!userId) {
    return { ok: false, items: [], error: 'User ID required.' };
  }

  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb
        .collection(COLLECTION)
        .where('contributorId', '==', userId)
        .limit(200)
        .get();
      const items: ContentSubmissionRecord[] = [];
      for (const doc of snap.docs) {
        const rec = normalizeRecord(doc.data() || {}, doc.id);
        if (rec && rec.contributorId === userId) {
          items.push(rec);
        }
      }
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return { ok: true, items };
    } catch (err: any) {
      return { ok: false, items: [], error: err?.message || 'Failed to load your submissions.' };
    }
  }

  if (!authToken) {
    return { ok: false, items: [], error: 'Authentication token required.' };
  }

  try {
    const queryUrl = `${getFirestoreBaseRestUrl()}:runQuery`;
    const resp = await fetch(queryUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: COLLECTION }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'contributorId' },
              op: 'EQUAL',
              value: { stringValue: userId }
            }
          },
          limit: 200
        }
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, items: [], error: parseFsError(errText, resp.status) };
    }

    const rows = (await resp.json()) as any[];
    const items: ContentSubmissionRecord[] = [];
    if (Array.isArray(rows)) {
      for (const row of rows) {
        if (!row?.document) continue;
        const parsed = fromFirestoreDoc(row.document);
        if (parsed && parsed.contributorId === userId) {
          items.push(parsed);
        }
      }
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return { ok: true, items };
  } catch (err: any) {
    return { ok: false, items: [], error: err?.message || 'Failed to reach Firestore.' };
  }
}

/**
 * Fetches a single submission strictly verifying that it belongs to userId.
 */
export async function getContentSubmissionForUserFromFirestore(
  id: string,
  userId: string,
  authToken?: string
): Promise<{ ok: boolean; item: ContentSubmissionRecord | null; notFound?: boolean; forbidden?: boolean; error?: string }> {
  if (!id || !userId) {
    return { ok: false, item: null, error: 'Missing submission ID or user ID.' };
  }

  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb.collection(COLLECTION).doc(id).get();
      if (!snap.exists) return { ok: true, item: null, notFound: true };
      const rec = normalizeRecord(snap.data() || {}, snap.id);
      if (!rec) return { ok: true, item: null, notFound: true };
      if (rec.contributorId !== userId) {
        return { ok: false, item: null, forbidden: true, error: 'You do not have permission to access this submission.' };
      }
      return { ok: true, item: rec };
    } catch (err: any) {
      return { ok: false, item: null, error: err?.message || 'Failed to load submission.' };
    }
  }

  if (!authToken) {
    return { ok: false, item: null, error: 'Authentication token required.' };
  }

  try {
    const resp = await fetch(`${getFirestoreBaseRestUrl()}/${COLLECTION}/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
      signal: AbortSignal.timeout(8000)
    });
    if (resp.status === 404) return { ok: true, item: null, notFound: true };
    if (resp.status === 403) {
      return { ok: false, item: null, forbidden: true, error: 'You do not have permission to access this submission.' };
    }
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, item: null, error: parseFsError(errText, resp.status) };
    }
    const rawDoc = await resp.json();
    const rec = fromFirestoreDoc(rawDoc);
    if (!rec) return { ok: true, item: null, notFound: true };
    if (rec.contributorId !== userId) {
      return { ok: false, item: null, forbidden: true, error: 'You do not have permission to access this submission.' };
    }
    return { ok: true, item: rec };
  } catch (err: any) {
    return { ok: false, item: null, error: err?.message || 'Failed to load submission.' };
  }
}

export async function updateContentSubmissionInFirestore(
  id: string,
  updates: Record<string, any>,
  adminToken?: string
): Promise<{ ok: boolean; error?: string; errorCode?: ContentSubmissionWriteErrorCode; httpStatus?: number }> {
  const cleanUpdates: Record<string, any> = {};
  for (const [k, v] of Object.entries(updates)) {
    if (v === undefined) continue;
    cleanUpdates[k] = v;
  }

  if (adminDb && isInitialized) {
    try {
      await adminDb.collection(COLLECTION).doc(id).update(cleanUpdates);
      return { ok: true };
    } catch (err: any) {
      const msg = err?.message || 'Failed to update content submission';
      const isPerm = String(err?.code || msg).toLowerCase().includes('permission');
      console.warn('[ContentSubmissionsStore] Admin SDK update error:', {
        collection: COLLECTION,
        submissionId: id,
        updateKeys: Object.keys(cleanUpdates),
        errorCode: isPerm ? 'permission_denied' : 'firestore_error',
        error: msg
      });
      return { ok: false, error: msg, errorCode: isPerm ? 'permission_denied' : 'firestore_error' };
    }
  }

  if (!adminToken) {
    return {
      ok: false,
      error: 'Authorization token required.',
      errorCode: 'permission_denied',
      httpStatus: 401
    };
  }

  const { projectId, databaseId } = readAppletConfig();
  const keys = Object.keys(cleanUpdates);

  try {
    const qs = new URLSearchParams();
    for (const k of keys) qs.append('updateMask.fieldPaths', k);

    const restFields: Record<string, any> = {};
    for (const k of keys) {
      restFields[k] = toFirestoreValue(cleanUpdates[k]);
    }

    const resp = await fetch(`${getFirestoreBaseRestUrl()}/${COLLECTION}/${encodeURIComponent(id)}?${qs.toString()}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ fields: restFields }),
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      const msg = parseFsError(errText, resp.status);
      const isPerm = resp.status === 403 || msg.toUpperCase().includes('PERMISSION_DENIED');
      console.warn('[ContentSubmissionsStore] Firestore REST update failed:', {
        projectId,
        databaseId,
        collection: COLLECTION,
        submissionId: id,
        status: resp.status,
        updateKeys: keys,
        errorCode: isPerm ? 'permission_denied' : 'firestore_error',
        error: msg
      });
      return {
        ok: false,
        error: msg,
        errorCode: isPerm ? 'permission_denied' : 'firestore_error',
        httpStatus: resp.status
      };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Failed to update content submission';
    console.warn('[ContentSubmissionsStore] Firestore REST update exception:', {
      projectId,
      databaseId,
      collection: COLLECTION,
      submissionId: id,
      updateKeys: keys,
      error: msg
    });
    return { ok: false, error: msg, errorCode: 'network_error' };
  }
}

export async function deleteContentSubmissionFromFirestore(
  id: string,
  adminToken?: string
): Promise<{ ok: boolean; error?: string }> {
  if (adminDb && isInitialized) {
    try {
      await adminDb.collection(COLLECTION).doc(id).delete();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to delete content submission' };
    }
  }

  if (!adminToken) {
    return { ok: false, error: 'Admin authorization token required.' };
  }

  try {
    const resp = await fetch(`${getFirestoreBaseRestUrl()}/${COLLECTION}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
      signal: AbortSignal.timeout(8000)
    });
    if (resp.ok || resp.status === 404) return { ok: true };
    const errText = await resp.text().catch(() => '');
    return { ok: false, error: parseFsError(errText, resp.status) };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to delete content submission' };
  }
}

/**
 * Attempts to persist a published canonical entity directly into Firestore via Admin SDK or admin REST token.
 */
export async function writePublishedEntityToFirestore(
  collectionName: 'opportunities' | 'resources' | 'skills',
  entityId: string,
  entityData: Record<string, any>,
  adminToken?: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanData = stripEmptyFields(entityData);

  if (adminDb && isInitialized) {
    try {
      await adminDb.collection(collectionName).doc(entityId).set(cleanData, { merge: true });
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || `Failed to save to ${collectionName}` };
    }
  }

  if (!adminToken) {
    return { ok: false, error: 'Admin authorization token required.' };
  }

  try {
    const resp = await fetch(
      `${getFirestoreBaseRestUrl()}/${collectionName}/${encodeURIComponent(entityId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ fields: toFirestoreFields(cleanData) }),
        signal: AbortSignal.timeout(8000)
      }
    );
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, error: parseFsError(errText, resp.status) };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || `Failed to publish to ${collectionName}` };
  }
}
