import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase/firestoreService';
import { UserNotification, ContentSubmissionType, SubmissionNotificationType, SubmissionNotificationStatus } from '../types/database';

const COLLECTION = 'user_notifications';

const VALID_SUB_TYPES: ContentSubmissionType[] = ['opportunity', 'resource', 'skill'];
const VALID_NOTIF_TYPES: SubmissionNotificationType[] = [
  'received',
  'under_review',
  'approved',
  'rejected',
  'correction_requested',
  'resubmitted',
  'published'
];
const VALID_STATUSES: SubmissionNotificationStatus[] = [
  'pending',
  'under_review',
  'approved',
  'rejected',
  'changes_requested',
  'resubmitted',
  'published'
];

function normalizeTimestamp(raw: any): string {
  if (typeof raw === 'string' && raw.length > 0) return raw;
  if (raw && typeof raw.toDate === 'function') {
    try {
      return raw.toDate().toISOString();
    } catch {}
  }
  if (raw && typeof raw.seconds === 'number') {
    return new Date(raw.seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

export function normalizeClientNotification(docId: string, data: Record<string, any>): UserNotification | null {
  const userId = typeof data.userId === 'string' ? data.userId.trim() : '';
  const submissionId = typeof data.submissionId === 'string' ? data.submissionId.trim() : '';
  if (!userId || !submissionId) return null;

  const submissionType: ContentSubmissionType = VALID_SUB_TYPES.includes(data.submissionType)
    ? data.submissionType
    : 'opportunity';
  const notificationType: SubmissionNotificationType = VALID_NOTIF_TYPES.includes(data.notificationType)
    ? data.notificationType
    : 'received';
  const status: SubmissionNotificationStatus = VALID_STATUSES.includes(data.status)
    ? data.status
    : 'pending';

  return {
    notificationId: String(data.notificationId || docId),
    userId,
    submissionId,
    submissionTitle: String(data.submissionTitle || 'Submission'),
    submissionType,
    submissionCategory:
      typeof data.submissionCategory === 'string' && data.submissionCategory.trim()
        ? data.submissionCategory.trim()
        : undefined,
    notificationType,
    title: String(data.title || 'Submission Update'),
    message: String(data.message || ''),
    status,
    isRead: Boolean(data.isRead),
    createdAt: normalizeTimestamp(data.createdAt),
    actionUrl:
      typeof data.actionUrl === 'string' && data.actionUrl.startsWith('/')
        ? data.actionUrl
        : undefined
  };
}

export function formatNotificationDateTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Recently';
  const diffMs = Date.now() - ts;
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60 && diffSec >= -60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60 && diffMin > 0) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24 && diffHr > 0) return `${diffHr}h ago`;

  return new Date(ts).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export const NotificationsService = {
  /**
   * Subscribes to the signed-in user's private notifications in real time.
   * Uses a single userId-scoped query (no composite index required) and sorts newest-first in memory.
   */
  subscribeToUserNotifications(
    userId: string,
    onUpdate: (items: UserNotification[]) => void,
    onError: (err: Error) => void,
    maxItems = 100
  ): () => void {
    if (!db || !userId) {
      onUpdate([]);
      return () => {};
    }

    const q = query(
      collection(db, COLLECTION),
      where('userId', '==', userId),
      limit(Math.max(1, Math.min(200, maxItems)))
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: UserNotification[] = [];
        snapshot.forEach((snapDoc) => {
          const parsed = normalizeClientNotification(snapDoc.id, snapDoc.data() as Record<string, any>);
          if (parsed && parsed.userId === userId) {
            items.push(parsed);
          }
        });
        items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        onUpdate(items);
      },
      (error) => {
        onError(error instanceof Error ? error : new Error(String(error)));
      }
    );

    return unsubscribe;
  },

  /**
   * Marks a single notification read/unread via Firestore (syncs across devices).
   * Falls back to authenticated backend API if client Firestore write is unavailable.
   */
  async setReadState(
    notificationId: string,
    isRead: boolean,
    authToken?: string | null
  ): Promise<void> {
    if (db) {
      try {
        await updateDoc(doc(db, COLLECTION, notificationId), { isRead });
        return;
      } catch (err) {
        if (!authToken) throw err;
      }
    }

    if (!authToken) {
      throw new Error('Authentication required to update notification.');
    }

    const resp = await fetch(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ isRead })
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error || 'Could not update notification status.');
    }
  },

  /**
   * Marks all unread notifications as read atomically using a Firestore writeBatch.
   */
  async markAllAsRead(
    unreadIds: string[],
    authToken?: string | null
  ): Promise<void> {
    if (unreadIds.length === 0) return;

    if (db) {
      try {
        const chunkSize = 400;
        for (let i = 0; i < unreadIds.length; i += chunkSize) {
          const batch = writeBatch(db);
          for (const id of unreadIds.slice(i, i + chunkSize)) {
            batch.update(doc(db, COLLECTION, id), { isRead: true });
          }
          await batch.commit();
        }
        return;
      } catch (err) {
        if (!authToken) throw err;
      }
    }

    if (!authToken) {
      throw new Error('Authentication required to mark notifications as read.');
    }

    const resp = await fetch('/api/notifications/mark-all-read', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` }
    });
    if (!resp.ok) {
      const data = await resp.json().catch(() => ({}));
      throw new Error(data.error || 'Could not mark all notifications as read.');
    }
  },

  /**
   * One-shot authenticated API fetch fallback (used only when live Firestore listener hits permission/offline errors).
   */
  async fetchViaApi(authToken: string): Promise<UserNotification[]> {
    const resp = await fetch('/api/notifications?limit=100', {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.success) {
      throw new Error(data.error || 'Could not load notifications.');
    }
    return Array.isArray(data.items) ? (data.items as UserNotification[]) : [];
  }
};
