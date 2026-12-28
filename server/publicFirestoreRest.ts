import fs from 'fs';
import path from 'path';
import { adminDb, isInitialized } from './firebaseAdmin.ts';

function readAppletConfig(): { projectId: string; databaseId: string } {
  let projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'opportunity-ghana';
  let databaseId = process.env.FIREBASE_DATABASE_ID || '(default)';
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (cfg.projectId) projectId = cfg.projectId;
      if (cfg.firestoreDatabaseId) databaseId = cfg.firestoreDatabaseId;
    }
  } catch {}
  return {
    projectId: (projectId || 'opportunity-ghana').trim(),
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

function parseFirestoreDoc(doc: any): Record<string, any> | null {
  if (!doc || !doc.fields || typeof doc.name !== 'string') return null;
  const parsed: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    parsed[k] = fromFirestoreValue(v);
  }
  const docId = doc.name.split('/').pop() || parsed.id;
  return { ...parsed, id: parsed.id || docId };
}

function parseRestError(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed?.error?.message) {
      return `${parsed.error.status ? `${parsed.error.status}: ` : ''}${parsed.error.message}`;
    }
  } catch {}
  return `Firestore HTTP ${status}`;
}

export const PRIVATE_PUBLIC_FIELDS = [
  'contributorId',
  'contributorEmail',
  'contributorName',
  'submittedBy',
  'submittedByEmail',
  'submittedByName',
  'submittedByUserId',
  'createdByUserId',
  'createdByEmail',
  'createdByName',
  'lastEditedByEmail',
  'lastEditedByName',
  'verifiedByEmail',
  'publishedByEmail',
  'reviewedByEmail',
  'adminNotes',
  'rejectionReason',
  'pendingImageKey'
] as const;

export function stripPrivateFieldsForPublic<T extends Record<string, any>>(item: T): T {
  const clean: Record<string, any> = { ...item };
  for (const field of PRIVATE_PUBLIC_FIELDS) {
    delete clean[field];
  }
  return clean as T;
}

export async function readCollectionFromFirestore(
  collectionName: 'opportunities' | 'resources' | 'skills',
  options?: {
    publicStatuses?: string[];
    includeUnpublished?: boolean;
    adminToken?: string;
    limitCount?: number;
  }
): Promise<{ ok: boolean; items: Record<string, any>[]; error?: string }> {
  const includeUnpublished = Boolean(options?.includeUnpublished);
  const publicStatuses = options?.publicStatuses || ['published'];
  const limitCount = options?.limitCount || 500;

  // 1. Credentialed Firebase Admin SDK
  if (adminDb && isInitialized) {
    try {
      const baseRef = adminDb.collection(collectionName);
      const snap = includeUnpublished
        ? await baseRef.limit(limitCount).get()
        : publicStatuses.length === 1
        ? await baseRef.where('status', '==', publicStatuses[0]).limit(limitCount).get()
        : await baseRef.where('status', 'in', publicStatuses).limit(limitCount).get();
      const items = snap.docs.map((d: any) => ({ id: d.id, ...d.data() }));
      return { ok: true, items };
    } catch (err: any) {
      return { ok: false, items: [], error: err?.message || `Failed to read ${collectionName}` };
    }
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options?.adminToken) {
    headers.Authorization = `Bearer ${options.adminToken}`;
  }

  // 2. Admin full listing via REST API (requires verified admin Bearer token)
  if (includeUnpublished) {
    if (!options?.adminToken) {
      return { ok: false, items: [], error: 'Admin authorization token required.' };
    }
    try {
      const items: Record<string, any>[] = [];
      let pageToken = '';
      let safety = 0;
      do {
        const qs = new URLSearchParams({ pageSize: '300' });
        if (pageToken) qs.set('pageToken', pageToken);
        const resp = await fetch(`${getFirestoreBaseRestUrl()}/${collectionName}?${qs.toString()}`, {
          headers,
          signal: AbortSignal.timeout(8000)
        });
        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          return { ok: false, items: [], error: parseRestError(errText, resp.status) };
        }
        const json = (await resp.json()) as any;
        if (Array.isArray(json.documents)) {
          for (const rawDoc of json.documents) {
            const parsed = parseFirestoreDoc(rawDoc);
            if (parsed) items.push(parsed);
          }
        }
        pageToken = json.nextPageToken || '';
        safety++;
      } while (pageToken && safety < 5);
      return { ok: true, items };
    } catch (err: any) {
      return { ok: false, items: [], error: err?.message || `Failed to read ${collectionName}` };
    }
  }

  // 3. Public filtered query via Firestore REST :runQuery (compatible with hardened firestore.rules)
  try {
    const whereClause =
      publicStatuses.length === 1
        ? {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: publicStatuses[0] }
            }
          }
        : {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'IN',
              value: {
                arrayValue: {
                  values: publicStatuses.map((s) => ({ stringValue: s }))
                }
              }
            }
          };

    const resp = await fetch(`${getFirestoreBaseRestUrl()}:runQuery`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collectionName }],
          where: whereClause,
          limit: limitCount
        }
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, items: [], error: parseRestError(errText, resp.status) };
    }

    const rows = (await resp.json()) as any[];
    const items: Record<string, any>[] = [];
    if (Array.isArray(rows)) {
      for (const row of rows) {
        if (!row?.document) continue;
        const parsed = parseFirestoreDoc(row.document);
        if (parsed) items.push(parsed);
      }
    }
    return { ok: true, items };
  } catch (err: any) {
    return { ok: false, items: [], error: err?.message || `Failed to reach Firestore for ${collectionName}` };
  }
}

export async function readOpportunityBySlugFromFirestore(
  slugOrId: string,
  options?: {
    publicStatuses?: string[];
  }
): Promise<{ ok: boolean; item: Record<string, any> | null; error?: string; needsFallback?: boolean }> {
  const cleanKey = (slugOrId || '').trim();
  if (!cleanKey || cleanKey.includes('/') || cleanKey.includes('..') || cleanKey.length > 200) {
    return { ok: true, item: null };
  }

  const publicStatuses = options?.publicStatuses || ['published', 'closed'];
  const isPublicDoc = (doc: Record<string, any> | null): boolean => {
    if (!doc) return false;
    if (!publicStatuses.includes(String(doc.status || ''))) return false;
    if (doc.submissionStatus === 'pending' || doc.submissionStatus === 'rejected') return false;
    return true;
  };

  // 1. Credentialed Firebase Admin SDK
  if (adminDb && isInitialized) {
    try {
      const colRef = adminDb.collection('opportunities');
      const bySlug = await colRef
        .where('slug', '==', cleanKey)
        .limit(5)
        .get();
      for (const d of bySlug.docs) {
        const data = { id: d.id, ...d.data() };
        if (isPublicDoc(data)) return { ok: true, item: data };
      }
      const byId = await colRef.doc(cleanKey).get();
      if (byId.exists) {
        const data = { id: byId.id, ...byId.data() };
        if (isPublicDoc(data)) return { ok: true, item: data };
      }
      return { ok: true, item: null };
    } catch (err: any) {
      return { ok: false, item: null, error: err?.message || 'Admin Firestore lookup failed', needsFallback: true };
    }
  }

  // 2. Public Firestore REST :runQuery (includes status filter required by firestore.rules)
  try {
    const queryResp = await fetch(`${getFirestoreBaseRestUrl()}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'opportunities' }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                {
                  fieldFilter: {
                    field: { fieldPath: 'slug' },
                    op: 'EQUAL',
                    value: { stringValue: cleanKey }
                  }
                },
                {
                  fieldFilter: {
                    field: { fieldPath: 'status' },
                    op: 'IN',
                    value: {
                      arrayValue: {
                        values: publicStatuses.map((s) => ({ stringValue: s }))
                      }
                    }
                  }
                }
              ]
            }
          },
          limit: 5
        }
      }),
      signal: AbortSignal.timeout(5000)
    });

    if (queryResp.ok) {
      const rows = (await queryResp.json()) as any[];
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (!row?.document) continue;
          const parsed = parseFirestoreDoc(row.document);
          if (parsed && isPublicDoc(parsed)) {
            return { ok: true, item: parsed };
          }
        }
      }
    } else {
      const errText = await queryResp.text().catch(() => '');
      const errorMsg = parseRestError(errText, queryResp.status);
      // Missing composite index (FAILED_PRECONDITION) or rule rejection -> signal caller to fall back to status-filtered collection scan
      return { ok: false, item: null, error: errorMsg, needsFallback: true };
    }

    // 3. Direct document ID lookup fallback (single document read)
    const docResp = await fetch(
      `${getFirestoreBaseRestUrl()}/opportunities/${encodeURIComponent(cleanKey)}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (docResp.ok) {
      const rawDoc = await docResp.json();
      const parsed = parseFirestoreDoc(rawDoc);
      if (parsed && isPublicDoc(parsed)) {
        return { ok: true, item: parsed };
      }
    }

    return { ok: true, item: null };
  } catch (err: any) {
    return { ok: false, item: null, error: err?.message || 'Firestore REST lookup failed', needsFallback: true };
  }
}

export async function writeDocToFirestoreRestOrAdmin(
  collectionName: 'opportunities' | 'resources' | 'skills',
  docId: string,
  data: Record<string, any>,
  adminToken?: string
): Promise<{ ok: boolean; error?: string }> {
  if (adminDb && isInitialized) {
    try {
      await adminDb.collection(collectionName).doc(docId).set(data, { merge: true });
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || `Failed to save to ${collectionName}` };
    }
  }

  if (!adminToken) {
    return { ok: false, error: 'Admin authorization token required.' };
  }

  try {
    const cleanData: Record<string, any> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v === undefined) continue;
      cleanData[k] = v;
    }
    const resp = await fetch(
      `${getFirestoreBaseRestUrl()}/${collectionName}/${encodeURIComponent(docId)}`,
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
      return { ok: false, error: parseRestError(errText, resp.status) };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || `Failed to save to ${collectionName}` };
  }
}

export async function deleteDocFromFirestoreRestOrAdmin(
  collectionName: 'opportunities' | 'resources' | 'skills',
  docId: string,
  adminToken?: string
): Promise<{ ok: boolean; error?: string }> {
  if (adminDb && isInitialized) {
    try {
      await adminDb.collection(collectionName).doc(docId).delete();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || `Failed to delete from ${collectionName}` };
    }
  }

  if (!adminToken) {
    return { ok: false, error: 'Admin authorization token required.' };
  }

  try {
    const resp = await fetch(
      `${getFirestoreBaseRestUrl()}/${collectionName}/${encodeURIComponent(docId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
        signal: AbortSignal.timeout(8000)
      }
    );
    if (resp.ok || resp.status === 404) return { ok: true };
    const errText = await resp.text().catch(() => '');
    return { ok: false, error: parseRestError(errText, resp.status) };
  } catch (err: any) {
    return { ok: false, error: err?.message || `Failed to delete from ${collectionName}` };
  }
}
