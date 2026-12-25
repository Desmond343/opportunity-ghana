import express from 'express';
import crypto from 'crypto';
import { requireAdminOrEditor, verifyUserToken, type AuthenticatedRequest } from './authMiddleware.ts';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUSES,
  computeFeedbackMetrics,
  createFeedbackInFirestore,
  listFeedbackFromFirestore,
  getFeedbackByIdFromFirestore,
  updateFeedbackInFirestore,
  deleteFeedbackFromFirestore,
  type FeedbackCategory,
  type FeedbackStatus,
  type FeedbackRecord
} from './feedbackStore.ts';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_ID_REGEX = /^fb_[a-zA-Z0-9_-]{6,80}$/;

// Sliding-window IP rate limiter (5 submissions per 10 minutes per IP)
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;
const rateLimitMap = new Map<string, number[]>();

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateLimitMap.get(clientKey) || []).filter((t) => t > windowStart);

  // Opportunistic cleanup so memory stays bounded
  if (rateLimitMap.size > 5000) {
    for (const [k, vals] of rateLimitMap.entries()) {
      const fresh = vals.filter((t) => t > windowStart);
      if (fresh.length === 0) rateLimitMap.delete(k);
      else rateLimitMap.set(k, fresh);
    }
  }

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitMap.set(clientKey, timestamps);
    return false;
  }

  timestamps.push(now);
  rateLimitMap.set(clientKey, timestamps);
  return true;
}

function getClientKey(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (rawIp || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
}

function sanitizeText(raw: unknown, maxLen: number, allowNewlines = false): string {
  if (typeof raw !== 'string') return '';
  // Remove null bytes and disallowed control characters
  let clean = allowNewlines
    ? raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    : raw.replace(/[\u0000-\u001F\u007F]/g, ' ');
  clean = clean.replace(/\r\n/g, '\n').trim();
  return clean.slice(0, maxLen);
}

function parseBearerToken(req: express.Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !/^Bearer\s+/i.test(header)) return undefined;
  const token = header.replace(/^Bearer\s+/i, '').trim();
  return token || undefined;
}

export function createFeedbackRouter() {
  const router = express.Router();

  // PUBLIC: Submit text-only feedback (guests & signed-in users)
  router.post('/feedback', async (req, res) => {
    try {
      // Rate limit check
      const clientKey = getClientKey(req);
      if (!checkRateLimit(clientKey)) {
        return res.status(429).json({
          success: false,
          error: 'You have submitted several feedback items recently. Please wait a few minutes before trying again.'
        });
      }

      const contentType = (req.headers['content-type'] || '').toLowerCase();
      if (contentType.includes('multipart/form-data')) {
        return res.status(400).json({
          success: false,
          error: 'File and image attachments are not supported for feedback submissions.'
        });
      }

      const body = (req.body && typeof req.body === 'object') ? req.body : {};

      // Honeypot check against automated spam bots
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        return res.status(201).json({
          success: true,
          message: 'Thank you for helping us improve Opportunity Ghana! Your feedback has been received.'
        });
      }

      // Validate category against strict allowlist
      const rawCategory = sanitizeText(body.category, 80);
      if (!FEEDBACK_CATEGORIES.includes(rawCategory as FeedbackCategory)) {
        return res.status(400).json({
          success: false,
          error: 'Please select a valid type of feedback.'
        });
      }
      const category = rawCategory as FeedbackCategory;

      // Validate required fields
      const subject = sanitizeText(body.subject, 160);
      if (subject.length < 3) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a subject (at least 3 characters).'
        });
      }

      const message = sanitizeText(body.message, 4000, true);
      if (message.length < 10) {
        return res.status(400).json({
          success: false,
          error: 'Please provide a message of at least 10 characters so we can understand your feedback.'
        });
      }

      // Optional affected page
      const affectedPageClean = sanitizeText(body.affectedPage, 250);
      const affectedPage = affectedPageClean.length > 0 ? affectedPageClean : null;

      // Optional email validation
      const rawEmail = sanitizeText(body.email, 254).toLowerCase();
      if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid email address or leave the email field blank.'
        });
      }

      // Optional authentication: derive userId strictly from verified Firebase ID token
      const bearerToken = parseBearerToken(req);
      let verifiedUserId: string | null = null;
      let verifiedUserEmail: string | null = null;
      let usableToken: string | undefined;
      if (bearerToken) {
        const verifiedUser = await verifyUserToken(bearerToken);
        if (verifiedUser) {
          verifiedUserId = verifiedUser.uid;
          verifiedUserEmail = verifiedUser.email ? verifiedUser.email.trim().toLowerCase() : null;
          usableToken = bearerToken;
        }
      }

      const finalEmail = rawEmail || verifiedUserEmail || null;

      const feedbackId = `fb_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
      const now = new Date().toISOString();
      const record: FeedbackRecord = {
        id: feedbackId,
        category,
        subject,
        message,
        affectedPage,
        email: finalEmail,
        userId: verifiedUserId,
        status: 'new',
        adminNotes: '',
        createdAt: now,
        updatedAt: now
      };

      const saveResult = await createFeedbackInFirestore(record, usableToken);
      if (!saveResult.ok) {
        return res.status(503).json({
          success: false,
          error: 'We could not save your feedback right now. Please try again in a moment.'
        });
      }

      return res.status(201).json({
        success: true,
        id: record.id,
        message: 'Thank you for helping us improve Opportunity Ghana! Your feedback has been received.'
      });
    } catch (err: any) {
      console.error('[FeedbackRouter] POST /api/feedback error:', err);
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          error: 'An unexpected error occurred while submitting feedback. Please try again.'
        });
      }
    }
  });

  // ADMIN ONLY: List feedback with optional category, status, and search filters + summary metrics
  router.get('/admin/feedback', requireAdminOrEditor, async (req: AuthenticatedRequest, res) => {
    const token = parseBearerToken(req);
    const result = await listFeedbackFromFirestore(token);
    if (!result.ok) {
      return res.status(503).json({
        success: false,
        error: result.error || 'Could not load feedback submissions from Firestore.'
      });
    }

    const metrics = computeFeedbackMetrics(result.items);
    let filtered = result.items;

    const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    if (categoryFilter && categoryFilter !== 'all' && FEEDBACK_CATEGORIES.includes(categoryFilter as FeedbackCategory)) {
      filtered = filtered.filter((item) => item.category === categoryFilter);
    }

    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    if (statusFilter && statusFilter !== 'all' && FEEDBACK_STATUSES.includes(statusFilter as FeedbackStatus)) {
      filtered = filtered.filter((item) => item.status === statusFilter);
    }

    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    if (search) {
      filtered = filtered.filter((item) =>
        item.subject.toLowerCase().includes(search) ||
        item.message.toLowerCase().includes(search) ||
        (item.email || '').toLowerCase().includes(search) ||
        (item.affectedPage || '').toLowerCase().includes(search)
      );
    }

    return res.json({
      success: true,
      items: filtered,
      metrics
    });
  });

  // ADMIN ONLY: Fetch single feedback record
  router.get('/admin/feedback/:id', requireAdminOrEditor, async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid feedback ID.' });
    }
    const token = parseBearerToken(req);
    const result = await getFeedbackByIdFromFirestore(id, token);
    if (!result.ok) {
      return res.status(503).json({ success: false, error: result.error || 'Failed to fetch feedback item.' });
    }
    if (!result.item) {
      return res.status(404).json({ success: false, error: 'Feedback submission not found.' });
    }
    return res.json({ success: true, item: result.item });
  });

  // ADMIN ONLY: Update status and/or internal admin notes
  router.patch('/admin/feedback/:id', requireAdminOrEditor, async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid feedback ID.' });
    }

    const body = (req.body && typeof req.body === 'object') ? req.body : {};
    const updates: {
      status?: FeedbackStatus;
      adminNotes?: string;
      reviewedBy: string;
      reviewedAt: string;
      updatedAt: string;
    } = {
      reviewedBy: req.user?.email || 'Administrator',
      reviewedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (body.status !== undefined) {
      const candidate = sanitizeText(body.status, 32);
      if (!FEEDBACK_STATUSES.includes(candidate as FeedbackStatus)) {
        return res.status(400).json({ success: false, error: 'Invalid feedback status.' });
      }
      updates.status = candidate as FeedbackStatus;
    }

    if (body.adminNotes !== undefined) {
      if (typeof body.adminNotes !== 'string') {
        return res.status(400).json({ success: false, error: 'Admin notes must be text.' });
      }
      updates.adminNotes = sanitizeText(body.adminNotes, 2000, true);
    }

    if (updates.status === undefined && updates.adminNotes === undefined) {
      return res.status(400).json({ success: false, error: 'No valid update fields provided.' });
    }

    const token = parseBearerToken(req);
    const result = await updateFeedbackInFirestore(id, updates, token);
    if (!result.ok) {
      return res.status(503).json({ success: false, error: result.error || 'Could not update feedback submission.' });
    }

    const refreshed = await getFeedbackByIdFromFirestore(id, token);
    return res.json({
      success: true,
      item: refreshed.item || undefined,
      message: 'Feedback updated successfully.'
    });
  });

  // ADMIN ONLY: Delete spam/inappropriate submission
  router.delete('/admin/feedback/:id', requireAdminOrEditor, async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid feedback ID.' });
    }

    const token = parseBearerToken(req);
    const delResult = await deleteFeedbackFromFirestore(id, token);
    if (!delResult.ok) {
      return res.status(503).json({ success: false, error: delResult.error || 'Could not delete feedback submission.' });
    }

    return res.json({ success: true, message: 'Feedback submission deleted.' });
  });

  return router;
}
