import express from 'express';
import crypto from 'node:crypto';
import { requireAdminOnly, verifyUserToken } from './authMiddleware.ts';
import {
  recordAnalyticsBatch,
  queryAnalyticsDashboard,
  queryRealtimeAnalytics,
  cleanupOldRawEvents,
  type AnalyticsRangePreset,
  type IncomingAnalyticsEvent
} from './analyticsStore.ts';

// Lightweight sliding-window rate limiter per client IP hash (avoids storing raw IPs)
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQUESTS = 90;

// Short cache for optional Bearer token role lookups during ingestion (prevents auth lookup storms)
const tokenRoleCache = new Map<string, { uid: string; role: string; expiresAt: number }>();
const TOKEN_CACHE_TTL_MS = 2 * 60 * 1000;

function getClientRateKey(req: express.Request): string {
  const xff = req.headers['x-forwarded-for'];
  const rawIp =
    (typeof xff === 'string' ? xff.split(',')[0].trim() : Array.isArray(xff) ? xff[0]?.trim() : '') ||
    req.socket?.remoteAddress ||
    'unknown';
  return crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 16);
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(key) || [];
  const active = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (active.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(key, active);
    return true;
  }
  active.push(now);
  rateBuckets.set(key, active);
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.length === 0 || now - v[v.length - 1] > RATE_WINDOW_MS) {
        rateBuckets.delete(k);
      }
    }
  }
  return false;
}

async function resolveOptionalUser(req: express.Request): Promise<{ uid: string; role: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex').slice(0, 24);
  const now = Date.now();
  const cached = tokenRoleCache.get(tokenHash);
  if (cached && cached.expiresAt > now) {
    return { uid: cached.uid, role: cached.role };
  }

  try {
    const user = await verifyUserToken(token);
    if (!user) return null;
    tokenRoleCache.set(tokenHash, { uid: user.uid, role: user.role, expiresAt: now + TOKEN_CACHE_TTL_MS });
    if (tokenRoleCache.size > 1000) {
      for (const [k, v] of tokenRoleCache.entries()) {
        if (v.expiresAt <= now) tokenRoleCache.delete(k);
      }
    }
    return { uid: user.uid, role: user.role };
  } catch {
    return null;
  }
}

const VALID_RANGES = new Set<AnalyticsRangePreset>(['today', '7d', '30d', '90d', '12m', 'custom']);

export function createAnalyticsRouter(): express.Router {
  const router = express.Router();

  /**
   * Public privacy-conscious analytics collector.
   * Accepts JSON or text/plain JSON payloads (for navigator.sendBeacon).
   */
  router.post(
    '/analytics/collect',
    express.text({ type: 'text/plain', limit: '64kb' }),
    async (req, res) => {
      try {
        const rateKey = getClientRateKey(req);
        if (isRateLimited(rateKey)) {
          return res.status(429).json({ ok: false, error: 'Too many analytics requests.' });
        }

        // Honor browser privacy signals server-side too
        const dnt = req.headers['dnt'];
        const gpc = req.headers['sec-gpc'];
        if (dnt === '1' || gpc === '1') {
          return res.status(202).json({ ok: true, accepted: 0, ignored: 0, reason: 'privacy_signal' });
        }

        let body: any = req.body;
        if (typeof body === 'string') {
          try {
            body = JSON.parse(body);
          } catch {
            return res.status(400).json({ ok: false, error: 'Invalid analytics payload.' });
          }
        }

        if (!body || typeof body !== 'object') {
          return res.status(400).json({ ok: false, error: 'Invalid analytics payload.' });
        }

        const rawEvents: IncomingAnalyticsEvent[] = Array.isArray(body.events)
          ? body.events
          : body.eventType
          ? [body]
          : [];

        if (rawEvents.length === 0) {
          return res.status(202).json({ ok: true, accepted: 0, ignored: 0 });
        }

        if (rawEvents.length > 25) {
          return res.status(400).json({ ok: false, error: 'Batch exceeds maximum of 25 events.' });
        }

        // If client indicates an active admin/editor session, drop immediately
        if (body.isInternalUser === true) {
          return res.status(202).json({ ok: true, accepted: 0, ignored: rawEvents.length, reason: 'admin_excluded' });
        }

        const verifiedUser = await resolveOptionalUser(req);
        const result = await recordAnalyticsBatch(rawEvents, {
          userAgent: String(req.headers['user-agent'] || ''),
          headers: req.headers,
          verifiedUser
        });

        return res.status(202).json({ ok: true, ...result });
      } catch (err) {
        console.warn('[analyticsRouter] collect error:', (err as Error)?.message);
        return res.status(202).json({ ok: true, accepted: 0, ignored: 0 });
      }
    }
  );

  /**
   * Admin-only full website analytics dashboard overview.
   */
  router.get('/admin/analytics/overview', requireAdminOnly, async (req, res) => {
    try {
      const rawRange = String(req.query.range || '30d').toLowerCase() as AnalyticsRangePreset;
      const range: AnalyticsRangePreset = VALID_RANGES.has(rawRange) ? rawRange : '30d';
      const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : undefined;
      const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : undefined;
      const activeWindowMinutes = req.query.activeWindowMinutes
        ? Number(req.query.activeWindowMinutes)
        : 5;

      const data = await queryAnalyticsDashboard({
        range,
        startDate,
        endDate,
        activeWindowMinutes: Number.isFinite(activeWindowMinutes) ? activeWindowMinutes : 5
      });

      return res.json({ success: true, data });
    } catch (err) {
      console.error('[analyticsRouter] overview error:', err);
      return res.status(500).json({
        success: false,
        error: 'Unable to load website analytics right now.'
      });
    }
  });

  /**
   * Admin-only real-time active visitor summary (strictly aggregated; no visitor IDs).
   */
  router.get('/admin/analytics/realtime', requireAdminOnly, async (req, res) => {
    try {
      const activeWindowMinutes = req.query.activeWindowMinutes
        ? Number(req.query.activeWindowMinutes)
        : 5;
      const data = await queryRealtimeAnalytics(
        Number.isFinite(activeWindowMinutes) ? activeWindowMinutes : 5
      );
      return res.json({ success: true, data });
    } catch (err) {
      console.error('[analyticsRouter] realtime error:', err);
      return res.status(500).json({
        success: false,
        error: 'Unable to load real-time visitor activity.'
      });
    }
  });

  /**
   * Admin-only retention cleanup for old raw analytics events (preserves daily aggregates).
   */
  router.post('/admin/analytics/cleanup', requireAdminOnly, async (req, res) => {
    try {
      const retentionDays = req.body?.retentionDays ? Number(req.body.retentionDays) : 90;
      const result = await cleanupOldRawEvents(
        Number.isFinite(retentionDays) ? retentionDays : 90
      );
      return res.json({ success: true, data: result });
    } catch (err) {
      console.error('[analyticsRouter] cleanup error:', err);
      return res.status(500).json({
        success: false,
        error: 'Unable to run analytics retention cleanup.'
      });
    }
  });

  return router;
}
