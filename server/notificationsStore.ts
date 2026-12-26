import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb, isInitialized } from './firebaseAdmin.ts';

export const USER_NOTIFICATIONS_COLLECTION = 'user_notifications';

export const SUBMISSION_NOTIFICATION_TYPES = [
  'received',
  'under_review',
  'approved',
  'rejected',
  'correction_requested',
  'resubmitted',
  'published'
] as const;
export type SubmissionNotificationType = (typeof SUBMISSION_NOTIFICATION_TYPES)[number];

export type SubmissionNotificationStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'changes_requested'
  | 'resubmitted'
  | 'published';

export type SubmissionContentType = 'opportunity' | 'resource' | 'skill';

export interface UserNotificationRecord {
  notificationId: string;
  userId: string;
  submissionId: string;
  submissionTitle: string;
  submissionType: SubmissionContentType;
  submissionCategory?: string;
  notificationType: SubmissionNotificationType;
  title: string;
  message: string;
  status: SubmissionNotificationStatus;
  isRead: boolean;
  createdAt: string;
  actionUrl?: string;
}

export interface NotificationDeliveryResult {
  status: 'sent' | 'skipped' | 'failed';
  event: SubmissionNotificationType;
  notificationId?: string;
  reason?: string;
  error?: string;
  driver?: string;
  timestamp: string;
}

export interface BuildNotificationInput {
  notificationType: SubmissionNotificationType;
  submissionId: string;
  submissionTitle: string;
  submissionType: SubmissionContentType;
  submissionCategory?: string;
  rejectionReason?: string;
  adminNotes?: string;
  publishedUrl?: string;
  isAlreadyPublished?: boolean;
  cycleCount?: number;
}

export interface CreateSubmissionNotificationInput extends BuildNotificationInput {
  contributorId?: string | null;
  authToken?: string;
  /**
   * Optional override for testing or custom stores; defaults to Firestore Admin SDK / REST API.
   */
  writer?: (record: UserNotificationRecord, authToken?: string) => Promise<{ ok: boolean; duplicate?: boolean; driver: string; error?: string }>;
  /**
   * Optional preference checker override for testing.
   */
  isInAppEnabled?: (userId: string) => Promise<boolean>;
}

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

function getFirestoreDocPath(collection: string, docId: string): string {
  const { projectId, databaseId } = readAppletConfig();
  return `projects/${projectId}/databases/${databaseId}/documents/${collection}/${docId}`;
}

function shortHash(value: string): string {
  return crypto.createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 10);
}

function sanitizeNotificationId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 180);
}

function sanitizeSingleLine(value: string | undefined, maxLen: number): string {
  if (!value) return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function sanitizeMultiLine(value: string | undefined, maxLen: number): string {
  if (!value) return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

export function getPublishedActionUrl(
  submissionType: SubmissionContentType,
  slugOrId?: string
): string | undefined {
  const clean = (slugOrId || '').trim().replace(/^\/+/, '');
  if (!clean) return undefined;
  if (submissionType === 'opportunity') return `/opportunities/${clean}`;
  if (submissionType === 'resource') return `/resources/${clean}`;
  return `/skills/${clean}`;
}

/**
 * Computes a deterministic notification ID so repeated saves of the exact same
 * status/reason never create duplicate notification records.
 */
export function buildDeterministicNotificationId(input: {
  submissionId: string;
  notificationType: SubmissionNotificationType;
  rejectionReason?: string;
  adminNotes?: string;
  isAlreadyPublished?: boolean;
  cycleCount?: number;
}): string {
  const subId = sanitizeNotificationId(input.submissionId);
  const cycleSuffix =
    typeof input.cycleCount === 'number' && input.cycleCount > 0 ? `_c${input.cycleCount}` : '';

  if (input.notificationType === 'rejected') {
    const reason = (input.rejectionReason || '').trim();
    const suffix = reason ? `_${shortHash(reason)}` : '';
    return sanitizeNotificationId(`notif_${subId}_rejected${cycleSuffix}${suffix}`);
  }
  if (input.notificationType === 'correction_requested') {
    const note = (input.adminNotes || '').trim();
    const suffix = note ? `_${shortHash(note)}` : '';
    return sanitizeNotificationId(`notif_${subId}_correction_requested${cycleSuffix}${suffix}`);
  }
  if (input.notificationType === 'resubmitted') {
    return sanitizeNotificationId(`notif_${subId}_resubmitted${cycleSuffix}`);
  }
  if (input.notificationType === 'approved' && input.isAlreadyPublished) {
    return sanitizeNotificationId(`notif_${subId}_approved_live`);
  }
  if (input.notificationType === 'under_review' && cycleSuffix) {
    return sanitizeNotificationId(`notif_${subId}_under_review${cycleSuffix}`);
  }
  return sanitizeNotificationId(`notif_${subId}_${input.notificationType}`);
}

/**
 * Builds the exact user-facing title, message, status, and action link for a submission event.
 */
export function buildNotificationContent(input: BuildNotificationInput): {
  title: string;
  message: string;
  status: SubmissionNotificationStatus;
  actionUrl?: string;
} {
  const cleanTitle = sanitizeSingleLine(input.submissionTitle, 200) || 'Your Submission';
  const cleanReason = sanitizeMultiLine(input.rejectionReason, 1500);
  const cleanNotes = sanitizeMultiLine(input.adminNotes, 1500);
  const safePublishedUrl =
    input.publishedUrl && input.publishedUrl.startsWith('/') ? input.publishedUrl.slice(0, 500) : undefined;
  const editUrl = `/my-submissions/${encodeURIComponent(input.submissionId)}/edit`;

  switch (input.notificationType) {
    case 'received':
      return {
        title: 'Submission Received',
        message: `Your submission "${cleanTitle}" has been successfully received and is awaiting administrative review.`,
        status: 'pending',
        actionUrl: '/my-submissions'
      };

    case 'under_review':
      return {
        title: 'Submission Under Review',
        message: `Your submission "${cleanTitle}" is currently being reviewed by the Opportunity Ghana team.`,
        status: 'under_review',
        actionUrl: '/my-submissions'
      };

    case 'resubmitted':
      return {
        title: 'Submission Resubmitted',
        message: `Your corrected submission "${cleanTitle}" has been received and is awaiting review by the Opportunity Ghana team.`,
        status: 'resubmitted',
        actionUrl: '/my-submissions'
      };

    case 'approved': {
      const message = input.isAlreadyPublished
        ? `Congratulations! Your submission "${cleanTitle}" has been approved and is now available on Opportunity Ghana.`
        : `Congratulations! Your submission "${cleanTitle}" has been approved.`;
      return {
        title: 'Submission Approved',
        message,
        status: 'approved',
        actionUrl: safePublishedUrl || '/my-submissions'
      };
    }

    case 'rejected': {
      const message = cleanReason
        ? `Your submission "${cleanTitle}" was not approved.\n\nReason: ${cleanReason}`
        : `Your submission "${cleanTitle}" was not approved.`;
      return {
        title: 'Submission Not Approved',
        message,
        status: 'rejected',
        actionUrl: '/my-submissions'
      };
    }

    case 'correction_requested': {
      const message = cleanNotes
        ? `Your submission "${cleanTitle}" requires changes before it can be approved.\n\nAdministrator instructions: ${cleanNotes}`
        : `Your submission "${cleanTitle}" requires changes before it can be approved. Please edit and resubmit your updated details.`;
      return {
        title: 'Corrections Requested',
        message,
        status: 'changes_requested',
        actionUrl: editUrl
      };
    }

    case 'published':
      return {
        title: 'Your Content Has Been Published!',
        message: `Your submission "${cleanTitle}" is now live on Opportunity Ghana.`,
        status: 'published',
        actionUrl: safePublishedUrl || '/opportunities'
      };
  }
}

function toFirestoreValue(val: unknown): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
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

export function normalizeNotificationDoc(
  raw: Record<string, any>,
  fallbackId: string
): UserNotificationRecord | null {
  const notificationId = String(raw.notificationId || fallbackId || '').trim();
  const userId = String(raw.userId || '').trim();
  const submissionId = String(raw.submissionId || '').trim();
  if (!notificationId || !userId || !submissionId) return null;

  let createdAtStr: string;
  const rawCreated = raw.createdAt;
  if (typeof rawCreated === 'string' && rawCreated.length > 0) {
    createdAtStr = rawCreated;
  } else if (rawCreated && typeof rawCreated.toDate === 'function') {
    createdAtStr = rawCreated.toDate().toISOString();
  } else if (rawCreated && typeof rawCreated._seconds === 'number') {
    createdAtStr = new Date(rawCreated._seconds * 1000).toISOString();
  } else {
    createdAtStr = new Date().toISOString();
  }

  const submissionType: SubmissionContentType =
    raw.submissionType === 'resource' || raw.submissionType === 'skill'
      ? raw.submissionType
      : 'opportunity';

  const notificationType: SubmissionNotificationType = SUBMISSION_NOTIFICATION_TYPES.includes(
    raw.notificationType
  )
    ? raw.notificationType
    : 'received';

  const statusValues: SubmissionNotificationStatus[] = [
    'pending',
    'under_review',
    'approved',
    'rejected',
    'changes_requested',
    'resubmitted',
    'published'
  ];
  const status: SubmissionNotificationStatus = statusValues.includes(raw.status)
    ? raw.status
    : 'pending';

  const rec: UserNotificationRecord = {
    notificationId,
    userId,
    submissionId,
    submissionTitle: String(raw.submissionTitle || 'Submission'),
    submissionType,
    notificationType,
    title: String(raw.title || 'Submission Update'),
    message: String(raw.message || ''),
    status,
    isRead: Boolean(raw.isRead),
    createdAt: createdAtStr
  };

  if (typeof raw.submissionCategory === 'string' && raw.submissionCategory.trim()) {
    rec.submissionCategory = raw.submissionCategory.trim();
  }
  if (typeof raw.actionUrl === 'string' && raw.actionUrl.trim()) {
    rec.actionUrl = raw.actionUrl.trim();
  }
  return rec;
}

/**
 * Checks whether in-app submission notifications are enabled for the contributor.
 * Defaults to true when preferences are not set or cannot be queried.
 */
export async function isUserInAppNotificationEnabled(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb.collection('users').doc(userId).get();
      if (!snap.exists) return true;
      const prefs = snap.data()?.notificationPreferences;
      if (prefs && typeof prefs.inAppSubmissionUpdates === 'boolean') {
        return prefs.inAppSubmissionUpdates;
      }
      return true;
    } catch {
      return true;
    }
  }
  return true;
}

/**
 * Writes a single notification document atomically with a server-generated timestamp
 * and precondition `exists: false` so duplicates are prevented even under concurrent saves.
 */
async function defaultWriteNotificationToFirestore(
  record: UserNotificationRecord,
  authToken?: string
): Promise<{ ok: boolean; duplicate?: boolean; driver: string; error?: string }> {
  // 1. Credentialed Firebase Admin SDK
  if (adminDb && isInitialized) {
    try {
      const docData: Record<string, any> = {
        notificationId: record.notificationId,
        userId: record.userId,
        submissionId: record.submissionId,
        submissionTitle: record.submissionTitle,
        submissionType: record.submissionType,
        notificationType: record.notificationType,
        title: record.title,
        message: record.message,
        status: record.status,
        isRead: false,
        createdAt: FieldValue.serverTimestamp()
      };
      if (record.submissionCategory) docData.submissionCategory = record.submissionCategory;
      if (record.actionUrl) docData.actionUrl = record.actionUrl;

      await adminDb.collection(USER_NOTIFICATIONS_COLLECTION).doc(record.notificationId).create(docData);
      return { ok: true, driver: 'admin-sdk' };
    } catch (err: any) {
      const code = String(err?.code || '');
      const msg = String(err?.message || 'Admin SDK notification create failed');
      if (code === '6' || code.toUpperCase() === 'ALREADY_EXISTS' || msg.toLowerCase().includes('already exists')) {
        return { ok: true, duplicate: true, driver: 'admin-sdk' };
      }
      return { ok: false, driver: 'admin-sdk', error: msg };
    }
  }

  // 2. Firestore REST `:commit` using verified Bearer token with server-side REQUEST_TIME timestamp
  if (!authToken) {
    return {
      ok: false,
      driver: 'none',
      error: 'No server credential or verified auth token available to write notification.'
    };
  }

  const fields: Record<string, any> = {
    notificationId: toFirestoreValue(record.notificationId),
    userId: toFirestoreValue(record.userId),
    submissionId: toFirestoreValue(record.submissionId),
    submissionTitle: toFirestoreValue(record.submissionTitle),
    submissionType: toFirestoreValue(record.submissionType),
    notificationType: toFirestoreValue(record.notificationType),
    title: toFirestoreValue(record.title),
    message: toFirestoreValue(record.message),
    status: toFirestoreValue(record.status),
    isRead: toFirestoreValue(false)
  };
  if (record.submissionCategory) fields.submissionCategory = toFirestoreValue(record.submissionCategory);
  if (record.actionUrl) fields.actionUrl = toFirestoreValue(record.actionUrl);

  const commitUrl = `${getFirestoreBaseRestUrl()}:commit`;
  const docName = getFirestoreDocPath(USER_NOTIFICATIONS_COLLECTION, record.notificationId);

  try {
    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields
            },
            updateTransforms: [
              {
                fieldPath: 'createdAt',
                setToServerValue: 'REQUEST_TIME'
              }
            ],
            currentDocument: {
              exists: false
            }
          }
        ]
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (resp.ok) {
      return { ok: true, driver: 'firestore-rest-auth' };
    }

    const errText = await resp.text().catch(() => '');
    if (resp.status === 409 || errText.includes('ALREADY_EXISTS') || errText.includes('already exists')) {
      return { ok: true, duplicate: true, driver: 'firestore-rest-auth' };
    }

    const msg = parseFsError(errText, resp.status);
    console.warn('[NotificationsStore] Firestore REST create failed:', {
      collection: USER_NOTIFICATIONS_COLLECTION,
      notificationType: record.notificationType,
      submissionType: record.submissionType,
      status: resp.status,
      error: msg
    });
    return { ok: false, driver: 'firestore-rest-auth', error: msg };
  } catch (err: any) {
    return {
      ok: false,
      driver: 'firestore-rest-auth',
      error: err?.message || 'Failed to reach Firestore for notification.'
    };
  }
}

/**
 * Generates and persists a submission status notification for the original contributor.
 * Never throws so valid submission/review workflows always complete gracefully.
 */
export async function createSubmissionNotification(
  input: CreateSubmissionNotificationInput
): Promise<NotificationDeliveryResult> {
  const timestamp = new Date().toISOString();
  const contributorId = typeof input.contributorId === 'string' ? input.contributorId.trim() : '';

  if (!contributorId) {
    return {
      status: 'skipped',
      event: input.notificationType,
      reason: 'Guest submission without a signed-in contributor account; in-app notification skipped.',
      timestamp
    };
  }

  try {
    const checkEnabled = input.isInAppEnabled || isUserInAppNotificationEnabled;
    const enabled = await checkEnabled(contributorId);
    if (!enabled) {
      return {
        status: 'skipped',
        event: input.notificationType,
        reason: 'Contributor has disabled in-app submission notifications.',
        timestamp
      };
    }

    const notificationId = buildDeterministicNotificationId({
      submissionId: input.submissionId,
      notificationType: input.notificationType,
      rejectionReason: input.rejectionReason,
      adminNotes: input.adminNotes,
      isAlreadyPublished: input.isAlreadyPublished,
      cycleCount: input.cycleCount
    });

    const content = buildNotificationContent(input);
    const record: UserNotificationRecord = {
      notificationId,
      userId: contributorId,
      submissionId: input.submissionId,
      submissionTitle: sanitizeSingleLine(input.submissionTitle, 200) || 'Submission',
      submissionType: input.submissionType,
      submissionCategory: sanitizeSingleLine(input.submissionCategory, 120) || undefined,
      notificationType: input.notificationType,
      title: content.title,
      message: content.message,
      status: content.status,
      isRead: false,
      createdAt: timestamp,
      actionUrl: content.actionUrl
    };

    const writeFn = input.writer || defaultWriteNotificationToFirestore;
    const writeRes = await writeFn(record, input.authToken);

    if (!writeRes.ok) {
      return {
        status: 'failed',
        event: input.notificationType,
        notificationId,
        error: writeRes.error || 'Could not save notification.',
        driver: writeRes.driver,
        timestamp
      };
    }

    if (writeRes.duplicate) {
      return {
        status: 'skipped',
        event: input.notificationType,
        notificationId,
        reason: 'Duplicate notification suppressed (already sent for this status/update).',
        driver: writeRes.driver,
        timestamp
      };
    }

    return {
      status: 'sent',
      event: input.notificationType,
      notificationId,
      driver: writeRes.driver,
      timestamp
    };
  } catch (err: any) {
    return {
      status: 'failed',
      event: input.notificationType,
      error: err?.message || 'Unexpected error creating notification.',
      timestamp
    };
  }
}

/**
 * Lists notifications belonging ONLY to the verified userId.
 */
export async function listUserNotificationsFromFirestore(
  userId: string,
  authToken?: string,
  maxLimit = 100
): Promise<{ ok: boolean; items: UserNotificationRecord[]; error?: string }> {
  if (!userId) return { ok: false, items: [], error: 'User ID required.' };
  const safeLimit = Math.max(1, Math.min(200, maxLimit));

  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb
        .collection(USER_NOTIFICATIONS_COLLECTION)
        .where('userId', '==', userId)
        .limit(safeLimit)
        .get();
      const items: UserNotificationRecord[] = [];
      for (const doc of snap.docs) {
        const parsed = normalizeNotificationDoc(doc.data() || {}, doc.id);
        if (parsed && parsed.userId === userId) {
          items.push(parsed);
        }
      }
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      return { ok: true, items };
    } catch (err: any) {
      return { ok: false, items: [], error: err?.message || 'Failed to load notifications.' };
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
          from: [{ collectionId: USER_NOTIFICATIONS_COLLECTION }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'userId' },
              op: 'EQUAL',
              value: { stringValue: userId }
            }
          },
          limit: safeLimit
        }
      }),
      signal: AbortSignal.timeout(8000)
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, items: [], error: parseFsError(errText, resp.status) };
    }

    const rows = (await resp.json()) as any[];
    const items: UserNotificationRecord[] = [];
    if (Array.isArray(rows)) {
      for (const row of rows) {
        if (!row?.document?.fields || typeof row.document.name !== 'string') continue;
        const parsedFields: Record<string, any> = {};
        for (const [k, v] of Object.entries(row.document.fields)) {
          parsedFields[k] = fromFirestoreValue(v);
        }
        const docId = row.document.name.split('/').pop() || parsedFields.notificationId;
        const rec = normalizeNotificationDoc(parsedFields, docId);
        if (rec && rec.userId === userId) {
          items.push(rec);
        }
      }
    }

    items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return { ok: true, items };
  } catch (err: any) {
    return { ok: false, items: [], error: err?.message || 'Failed to fetch notifications.' };
  }
}

/**
 * Marks a single notification read/unread after strictly verifying ownership.
 */
export async function setNotificationReadState(
  userId: string,
  notificationId: string,
  isRead: boolean,
  authToken?: string
): Promise<{ ok: boolean; notFound?: boolean; forbidden?: boolean; error?: string }> {
  if (!userId || !notificationId) {
    return { ok: false, error: 'Missing userId or notificationId.' };
  }

  if (adminDb && isInitialized) {
    try {
      const ref = adminDb.collection(USER_NOTIFICATIONS_COLLECTION).doc(notificationId);
      const snap = await ref.get();
      if (!snap.exists) return { ok: false, notFound: true, error: 'Notification not found.' };
      if (snap.data()?.userId !== userId) {
        return { ok: false, forbidden: true, error: 'You cannot modify another user\'s notification.' };
      }
      await ref.update({ isRead: Boolean(isRead) });
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Failed to update notification.' };
    }
  }

  if (!authToken) {
    return { ok: false, error: 'Authentication token required.' };
  }

  try {
    const docUrl = `${getFirestoreBaseRestUrl()}/${USER_NOTIFICATIONS_COLLECTION}/${encodeURIComponent(notificationId)}`;
    const getResp = await fetch(docUrl, {
      headers: { Authorization: `Bearer ${authToken}` },
      signal: AbortSignal.timeout(8000)
    });
    if (getResp.status === 404) return { ok: false, notFound: true, error: 'Notification not found.' };
    if (getResp.status === 403) return { ok: false, forbidden: true, error: 'You cannot access this notification.' };
    if (!getResp.ok) {
      const errText = await getResp.text().catch(() => '');
      return { ok: false, error: parseFsError(errText, getResp.status) };
    }
    const rawDoc = (await getResp.json()) as any;
    const ownerId = rawDoc?.fields?.userId?.stringValue;
    if (ownerId !== userId) {
      return { ok: false, forbidden: true, error: 'You cannot modify another user\'s notification.' };
    }

    const patchResp = await fetch(`${docUrl}?updateMask.fieldPaths=isRead`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        fields: {
          isRead: { booleanValue: Boolean(isRead) }
        }
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!patchResp.ok) {
      const errText = await patchResp.text().catch(() => '');
      return { ok: false, error: parseFsError(errText, patchResp.status) };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to update notification.' };
  }
}

/**
 * Marks all unread notifications belonging to the verified user as read.
 */
export async function markAllUserNotificationsRead(
  userId: string,
  authToken?: string
): Promise<{ ok: boolean; updatedCount: number; error?: string }> {
  const listRes = await listUserNotificationsFromFirestore(userId, authToken, 200);
  if (!listRes.ok) return { ok: false, updatedCount: 0, error: listRes.error };

  const unread = listRes.items.filter((n) => !n.isRead);
  if (unread.length === 0) return { ok: true, updatedCount: 0 };

  if (adminDb && isInitialized) {
    try {
      const batch = adminDb.batch();
      for (const n of unread) {
        batch.update(adminDb.collection(USER_NOTIFICATIONS_COLLECTION).doc(n.notificationId), { isRead: true });
      }
      await batch.commit();
      return { ok: true, updatedCount: unread.length };
    } catch (err: any) {
      return { ok: false, updatedCount: 0, error: err?.message || 'Failed to mark all notifications read.' };
    }
  }

  if (!authToken) {
    return { ok: false, updatedCount: 0, error: 'Authentication token required.' };
  }

  try {
    const commitUrl = `${getFirestoreBaseRestUrl()}:commit`;
    const writes = unread.map((n) => ({
      update: {
        name: getFirestoreDocPath(USER_NOTIFICATIONS_COLLECTION, n.notificationId),
        fields: {
          isRead: { booleanValue: true }
        }
      },
      updateMask: {
        fieldPaths: ['isRead']
      }
    }));

    const resp = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ writes }),
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, updatedCount: 0, error: parseFsError(errText, resp.status) };
    }
    return { ok: true, updatedCount: unread.length };
  } catch (err: any) {
    return { ok: false, updatedCount: 0, error: err?.message || 'Failed to mark all notifications read.' };
  }
}

export interface NotificationPreferencesRecord {
  inAppSubmissionUpdates: boolean;
  emailSubmissionUpdates: boolean;
}

export async function getUserNotificationPreferences(
  userId: string,
  authToken?: string
): Promise<{ ok: boolean; preferences: NotificationPreferencesRecord; error?: string }> {
  const defaults: NotificationPreferencesRecord = {
    inAppSubmissionUpdates: true,
    emailSubmissionUpdates: false
  };
  if (!userId) return { ok: false, preferences: defaults, error: 'User ID required.' };

  if (adminDb && isInitialized) {
    try {
      const snap = await adminDb.collection('users').doc(userId).get();
      const prefs = snap.exists ? snap.data()?.notificationPreferences : undefined;
      return {
        ok: true,
        preferences: {
          inAppSubmissionUpdates: typeof prefs?.inAppSubmissionUpdates === 'boolean' ? prefs.inAppSubmissionUpdates : true,
          emailSubmissionUpdates: typeof prefs?.emailSubmissionUpdates === 'boolean' ? prefs.emailSubmissionUpdates : false
        }
      };
    } catch (err: any) {
      return { ok: false, preferences: defaults, error: err?.message };
    }
  }

  if (!authToken) return { ok: true, preferences: defaults };

  try {
    const resp = await fetch(`${getFirestoreBaseRestUrl()}/users/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) return { ok: true, preferences: defaults };
    const rawDoc = (await resp.json()) as any;
    const prefsVal = fromFirestoreValue(rawDoc?.fields?.notificationPreferences) || {};
    return {
      ok: true,
      preferences: {
        inAppSubmissionUpdates:
          typeof prefsVal.inAppSubmissionUpdates === 'boolean' ? prefsVal.inAppSubmissionUpdates : true,
        emailSubmissionUpdates:
          typeof prefsVal.emailSubmissionUpdates === 'boolean' ? prefsVal.emailSubmissionUpdates : false
      }
    };
  } catch {
    return { ok: true, preferences: defaults };
  }
}

export async function updateUserNotificationPreferences(
  userId: string,
  preferences: NotificationPreferencesRecord,
  authToken?: string
): Promise<{ ok: boolean; preferences: NotificationPreferencesRecord; error?: string }> {
  const clean: NotificationPreferencesRecord = {
    inAppSubmissionUpdates: Boolean(preferences.inAppSubmissionUpdates),
    emailSubmissionUpdates: Boolean(preferences.emailSubmissionUpdates)
  };
  if (!userId) return { ok: false, preferences: clean, error: 'User ID required.' };

  if (adminDb && isInitialized) {
    try {
      await adminDb.collection('users').doc(userId).set(
        {
          notificationPreferences: clean,
          updatedAt: new Date().toISOString()
        },
        { merge: true }
      );
      return { ok: true, preferences: clean };
    } catch (err: any) {
      return { ok: false, preferences: clean, error: err?.message || 'Failed to save preferences.' };
    }
  }

  if (!authToken) {
    return { ok: false, preferences: clean, error: 'Authentication token required.' };
  }

  try {
    const url = `${getFirestoreBaseRestUrl()}/users/${encodeURIComponent(userId)}?updateMask.fieldPaths=notificationPreferences&updateMask.fieldPaths=updatedAt`;
    const resp = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        fields: {
          notificationPreferences: {
            mapValue: {
              fields: {
                inAppSubmissionUpdates: { booleanValue: clean.inAppSubmissionUpdates },
                emailSubmissionUpdates: { booleanValue: clean.emailSubmissionUpdates }
              }
            }
          },
          updatedAt: { stringValue: new Date().toISOString() }
        }
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      return { ok: false, preferences: clean, error: parseFsError(errText, resp.status) };
    }
    return { ok: true, preferences: clean };
  } catch (err: any) {
    return { ok: false, preferences: clean, error: err?.message || 'Failed to update preferences.' };
  }
}
