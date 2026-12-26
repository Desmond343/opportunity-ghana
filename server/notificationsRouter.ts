import express from 'express';
import { verifyUserToken } from './authMiddleware.ts';
import {
  listUserNotificationsFromFirestore,
  setNotificationReadState,
  markAllUserNotificationsRead,
  getUserNotificationPreferences,
  updateUserNotificationPreferences
} from './notificationsStore.ts';

function extractBearerToken(req: express.Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim() || undefined;
  }
  return undefined;
}

const SAFE_NOTIF_ID_REGEX = /^[a-zA-Z0-9_-]{6,200}$/;

export function createNotificationsRouter() {
  const router = express.Router();

  // Strictly authenticated helper — derives userId exclusively from verified Firebase ID token
  async function requireVerifiedUser(
    req: express.Request,
    res: express.Response
  ): Promise<{ uid: string; token: string } | null> {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ success: false, error: 'Unauthorized: Authentication token is required.' });
      return null;
    }
    const verified = await verifyUserToken(token);
    if (!verified?.uid) {
      res.status(401).json({ success: false, error: 'Unauthorized: Invalid or expired authentication token.' });
      return null;
    }
    return { uid: verified.uid, token };
  }

  // GET /api/notifications — Retrieve ONLY the authenticated user's own notifications
  router.get('/notifications', async (req, res) => {
    const auth = await requireVerifiedUser(req, res);
    if (!auth) return;

    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(200, Math.floor(rawLimit)) : 100;

    const result = await listUserNotificationsFromFirestore(auth.uid, auth.token, limit);
    if (!result.ok) {
      return res.status(503).json({
        success: false,
        error: result.error || 'Could not load notifications.'
      });
    }

    const unreadCount = result.items.filter((n) => !n.isRead).length;
    return res.json({
      success: true,
      items: result.items,
      unreadCount
    });
  });

  // PATCH /api/notifications/:notificationId/read — Mark a single notification as read/unread (owner only)
  router.patch('/notifications/:notificationId/read', async (req, res) => {
    const auth = await requireVerifiedUser(req, res);
    if (!auth) return;

    const notificationId = String(req.params.notificationId || '').trim();
    if (!SAFE_NOTIF_ID_REGEX.test(notificationId)) {
      return res.status(400).json({ success: false, error: 'Invalid notification ID.' });
    }

    const isRead = req.body && typeof req.body.isRead === 'boolean' ? req.body.isRead : true;
    const result = await setNotificationReadState(auth.uid, notificationId, isRead, auth.token);
    if (!result.ok) {
      if (result.notFound) return res.status(404).json({ success: false, error: result.error });
      if (result.forbidden) return res.status(403).json({ success: false, error: result.error });
      return res.status(503).json({ success: false, error: result.error || 'Could not update notification.' });
    }

    return res.json({ success: true, notificationId, isRead });
  });

  // POST /api/notifications/mark-all-read — Mark all of the authenticated user's notifications as read
  router.post('/notifications/mark-all-read', async (req, res) => {
    const auth = await requireVerifiedUser(req, res);
    if (!auth) return;

    const result = await markAllUserNotificationsRead(auth.uid, auth.token);
    if (!result.ok) {
      return res.status(503).json({
        success: false,
        error: result.error || 'Could not mark notifications as read.'
      });
    }

    return res.json({
      success: true,
      updatedCount: result.updatedCount
    });
  });

  // GET /api/notifications/preferences — Load authenticated user's notification preferences
  router.get('/notifications/preferences', async (req, res) => {
    const auth = await requireVerifiedUser(req, res);
    if (!auth) return;

    const result = await getUserNotificationPreferences(auth.uid, auth.token);
    return res.json({
      success: result.ok,
      preferences: result.preferences,
      emailDeliverySupported: false
    });
  });

  // PATCH /api/notifications/preferences — Save authenticated user's notification preferences
  router.patch('/notifications/preferences', async (req, res) => {
    const auth = await requireVerifiedUser(req, res);
    if (!auth) return;

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const inAppSubmissionUpdates =
      typeof body.inAppSubmissionUpdates === 'boolean' ? body.inAppSubmissionUpdates : true;
    const emailSubmissionUpdates =
      typeof body.emailSubmissionUpdates === 'boolean' ? body.emailSubmissionUpdates : false;

    const result = await updateUserNotificationPreferences(
      auth.uid,
      { inAppSubmissionUpdates, emailSubmissionUpdates },
      auth.token
    );
    if (!result.ok) {
      return res.status(503).json({
        success: false,
        error: result.error || 'Could not save notification preferences.'
      });
    }

    return res.json({
      success: true,
      preferences: result.preferences,
      emailDeliverySupported: false
    });
  });

  return router;
}
