import fs from 'fs';
import path from 'path';
import { adminDb, isInitialized } from './firebaseAdmin.ts';

export const FEEDBACK_CATEGORIES = [
  'General Feedback',
  'Share My Experience',
  'Suggest an Improvement',
  'Report a Problem',
  'Website Bug or Technical Issue',
  'Other'
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_STATUSES = [
  'new',
  'under_review',
  'resolved',
  'closed'
] as const;

export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export interface FeedbackRecord {
  id: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  affectedPage: string | null;
  email: string | null;
  userId: string | null;
  status: FeedbackStatus;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface FeedbackMetrics {
  total: number;
  new: number;
  under_review: number;
  resolved: number;
  closed: number;
}

const COLLECTION = 'user_feedback';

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
  return { stringValue: String(val) };
}

function toFirestoreFields(record: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v === undefined) continue;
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
  return undefined;
}

function fromFirestoreDoc(doc: any): FeedbackRecord | null {
  if (!doc || !doc.fields || typeof doc.name !== 'string') return null;
  const parsed: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    parsed[k] = fromFirestoreValue(v);
  }
  const docId = doc.name.split('/').pop() || parsed.id;
  if (!docId || !parsed.subject) return null;

  return {
    id: String(parsed.id || docId),
    category: (FEEDBACK_CATEGORIES.includes(parsed.category) ? parsed.category : 'Other') as FeedbackCategory,
    subject: String(parsed.subject || ''),
    message: String(parsed.message || ''),
    affectedPage: parsed.affectedPage ?? null,
    email: parsed.email ?? null,
    userId: parsed.userId ?? null,
    status: (FEEDBACK_STATUSES.includes(parsed.status) ? parsed.status : 'new') as FeedbackStatus,
    adminNotes: typeof parsed.adminNotes === 'string' ? parsed.adminNotes : '',
    createdAt: String(parsed.createdAt || doc.createTime || new Date().toISOString()),
    updatedAt: String(parsed.updatedAt || doc.updateTime || parsed.createdAt || new Date().toISOString()),
    ...(parsed.reviewedBy ? { reviewedBy: String(parsed.reviewedBy) } : {}),
    ...(parsed.reviewedAt ? { reviewedAt: String(parsed.reviewedAt) } : {})
  };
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

export function computeFeedbackMetrics(items: FeedbackRecord[]): FeedbackMetrics {
  const metrics: FeedbackMetrics = {
    total: items.length,
    new: 0,
    under_review: 0,
    resolved: 0,
    closed: 0
  };
  for (const item of items) {
    if (item.status === 'new') metrics.new++;
    else if (item.status === 'under_review') metrics.under_review++;
    else if (item.status === 'resolved') metrics.resolved++;
    else if (item.status === 'closed') metrics.closed++;
  }
  return metrics;
}

export async function createFeedbackInFirestore(
  record: FeedbackRecord,
  authToken?: string
): Promise<{ ok: boolean; driver: string; error?: string }> {
  // 1. Credentialed Firebase Admin SDK
  if (adminDb && isInitialized) {
    try {
      await adminDb.collection(COLLECTION).doc(record.id).set(record);
      return { ok: true, driver: 'admin-sdk' };
    } catch (err: any) {
      console.warn('[FeedbackStore] Admin SDK create error:', err?.message || err);
      return { ok: false, driver: 'admin-sdk', error: err?.message || 'Admin SDK write failed' };
    }
  }

  // 2. Firestore REST API using existing Firebase config (works for authenticated users and guests per firestore.rules)
  const restBase = getFirestoreBaseRestUrl();
  const { apiKey } = readAppletConfig();
  const docData: Record<string, any> = {
    id: record.id,
    category: record.category,
    subject: record.subject,
    message: record.message,
    status: 'new',
    adminNotes: '',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
  if (record.affectedPage !== null && record.affectedPage !== undefined && record.affectedPage !== '') {
    docData.affectedPage = record.affectedPage;
  }
  if (record.email !== null && record.email !== undefined && record.email !== '') {
    docData.email = record.email;
  }
  if (record.userId !== null && record.userId !== undefined && record.userId !== '') {
    docData.userId = record.userId;
  }
  const payload = toFirestoreFields(docData);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let url = `${restBase}/${COLLECTION}?documentId=${encodeURIComponent(record.id)}`;
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  } else if (apiKey) {
    url += `&key=${encodeURIComponent(apiKey)}`;
  } else {
    return { ok: false, driver: 'none', error: 'Firebase configuration unavailable on server.' };
  }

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
    if (resp.status === 403) {
      console.warn(
        '[FeedbackStore] Firestore REST create failed:',
        resp.status,
        msg,
        '(Verify firestore.rules for /user_feedback is published to the live database.)'
      );
    } else {
      console.warn('[FeedbackStore] Firestore REST create failed:', resp.status, msg);
    }
    return { ok: false, driver: 'firestore-rest', error: msg };
  } catch (err: any) {
    const msg = err?.message || 'Failed to reach Firestore';
    console.warn('[FeedbackStore] Firestore REST create exception:', msg);
    return { ok: false, driver: 'firestore-rest', error: msg };
  }
}

export async function listFeedbackFromFirestore(
  adminToken?: string
): Promise<{ ok: boolean; items: FeedbackRecord[]; error?: string }> {
  // 1. Credentialed Firebase Admin SDK
  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb
        .collection(COLLECTION)
        .orderBy('createdAt', 'desc')
        .limit(500)
        .get();
      const items: FeedbackRecord[] = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          id: String(data.id || d.id),
          category: (FEEDBACK_CATEGORIES.includes(data.category) ? data.category : 'Other') as FeedbackCategory,
          subject: String(data.subject || ''),
          message: String(data.message || ''),
          affectedPage: data.affectedPage ?? null,
          email: data.email ?? null,
          userId: data.userId ?? null,
          status: (FEEDBACK_STATUSES.includes(data.status) ? data.status : 'new') as FeedbackStatus,
          adminNotes: typeof data.adminNotes === 'string' ? data.adminNotes : '',
          createdAt: String(data.createdAt || new Date().toISOString()),
          updatedAt: String(data.updatedAt || data.createdAt || new Date().toISOString()),
          ...(data.reviewedBy ? { reviewedBy: String(data.reviewedBy) } : {}),
          ...(data.reviewedAt ? { reviewedAt: String(data.reviewedAt) } : {})
        };
      });
      return { ok: true, items };
    } catch (err: any) {
      console.warn('[FeedbackStore] Admin SDK list error:', err?.message || err);
      return { ok: false, items: [], error: err?.message || 'Failed to load feedback' };
    }
  }

  // 2. Firestore REST API using verified admin Bearer token
  if (!adminToken) {
    return { ok: false, items: [], error: 'Admin authorization token required.' };
  }

  try {
    const items: FeedbackRecord[] = [];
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

export async function getFeedbackByIdFromFirestore(
  id: string,
  adminToken?: string
): Promise<{ ok: boolean; item: FeedbackRecord | null; error?: string }> {
  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb.collection(COLLECTION).doc(id).get();
      if (!snap.exists) return { ok: true, item: null };
      const data = snap.data() || {};
      return {
        ok: true,
        item: {
          id: String(data.id || snap.id),
          category: (FEEDBACK_CATEGORIES.includes(data.category) ? data.category : 'Other') as FeedbackCategory,
          subject: String(data.subject || ''),
          message: String(data.message || ''),
          affectedPage: data.affectedPage ?? null,
          email: data.email ?? null,
          userId: data.userId ?? null,
          status: (FEEDBACK_STATUSES.includes(data.status) ? data.status : 'new') as FeedbackStatus,
          adminNotes: typeof data.adminNotes === 'string' ? data.adminNotes : '',
          createdAt: String(data.createdAt || new Date().toISOString()),
          updatedAt: String(data.updatedAt || data.createdAt || new Date().toISOString()),
          ...(data.reviewedBy ? { reviewedBy: String(data.reviewedBy) } : {}),
          ...(data.reviewedAt ? { reviewedAt: String(data.reviewedAt) } : {})
        }
      };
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
    return { ok: false, item: null, error: err?.message || 'Failed to fetch feedback item' };
  }
}

export async function updateFeedbackInFirestore(
  id: string,
  updates: { status?: FeedbackStatus; adminNotes?: string; reviewedBy: string; reviewedAt: string; updatedAt: string },
  adminToken?: string
): Promise<{ ok: boolean; error?: string }> {
  if (adminDb && isInitialized) {
    try {
      await adminDb.collection(COLLECTION).doc(id).update(updates);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to update feedback' };
    }
  }

  if (!adminToken) {
    return { ok: false, error: 'Admin authorization token required.' };
  }

  try {
    const keys = Object.keys(updates).filter((k) => (updates as any)[k] !== undefined);
    const qs = new URLSearchParams();
    for (const k of keys) qs.append('updateMask.fieldPaths', k);

    const resp = await fetch(`${getFirestoreBaseRestUrl()}/${COLLECTION}/${encodeURIComponent(id)}?${qs.toString()}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ fields: toFirestoreFields(updates) }),
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, error: parseFsError(errText, resp.status) };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to update feedback' };
  }
}

export async function deleteFeedbackFromFirestore(
  id: string,
  adminToken?: string
): Promise<{ ok: boolean; error?: string }> {
  if (adminDb && isInitialized) {
    try {
      await adminDb.collection(COLLECTION).doc(id).delete();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to delete feedback' };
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
    return { ok: false, error: err?.message || 'Failed to delete feedback' };
  }
}
