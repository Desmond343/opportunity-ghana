import express from 'express';
import { googleSheetsRouter } from './googleSheetsRouter.ts';

function getSingleHeader(val: string | string[] | undefined): string {
  if (!val) return '';
  const raw = Array.isArray(val) ? val[0] : val;
  return (raw || '').split(',')[0].trim();
}

export function normalizeVercelRequestUrl(req: any): string {
  const currentUrl = typeof req.url === 'string' ? req.url : '/';
  const [currentPath, currentQuery = ''] = currentUrl.split('?');

  if (currentPath && currentPath !== '/' && currentPath !== '/api' && currentPath !== '/api/') {
    return currentUrl;
  }

  // 1. Direct Vercel / proxy original URI headers
  const headerCandidates = [
    getSingleHeader(req.headers?.['x-vercel-original-url']),
    getSingleHeader(req.headers?.['x-forwarded-uri']),
    getSingleHeader(req.headers?.['x-invoke-path'])
  ];

  for (const candidate of headerCandidates) {
    if (candidate && candidate.startsWith('/api/') && candidate !== '/api/') {
      if (candidate.includes('?') || !currentQuery) return candidate;
      return `${candidate}?${currentQuery}`;
    }
  }

  // 2. x-now-route-matches from vercel.json rewrite capture group (1=...)
  const routeMatches = getSingleHeader(req.headers?.['x-now-route-matches']);
  if (routeMatches) {
    try {
      const params = new URLSearchParams(routeMatches);
      const captured = params.get('1') || params.get('path');
      if (captured) {
        const cleanSub = captured.replace(/^\/+/, '');
        return currentQuery ? `/api/${cleanSub}?${currentQuery}` : `/api/${cleanSub}`;
      }
    } catch {}
  }

  // 3. Catch-all query param ?path=... (used by /api/[...path].ts)
  const qPath = req.query?.path;
  if (qPath) {
    const joined = Array.isArray(qPath) ? qPath.join('/') : String(qPath);
    const cleanSub = joined.replace(/^\/+/, '');
    if (cleanSub) {
      return currentQuery ? `/api/${cleanSub}?${currentQuery}` : `/api/${cleanSub}`;
    }
  }

  return currentUrl;
}

// Lightweight Express app strictly for /api/admin/google-sheets/* (zero Vite/JSX/legacy imports)
const sheetsApp = express();
sheetsApp.use(express.json({ limit: '2mb' }));
sheetsApp.use(express.urlencoded({ extended: true }));

sheetsApp.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Google-Access-Token');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

sheetsApp.use('/api/admin/google-sheets', googleSheetsRouter);

sheetsApp.use((err: any, req: any, res: any, next: any) => {
  if (res.headersSent) return next(err);
  return res.status(500).json({
    success: false,
    code: err?.code || 'sheets_internal_error',
    error: err?.message || 'Unexpected error in Google Sheets service'
  });
});

let cachedMainApp: any = null;

export async function handleVercelApiRequest(req: any, res: any) {
  const normalizedUrl = normalizeVercelRequestUrl(req);
  req.url = normalizedUrl;

  const pathOnly = normalizedUrl.split('?')[0] || '';
  if (pathOnly.startsWith('/api/admin/google-sheets')) {
    return sheetsApp(req, res);
  }

  try {
    if (!cachedMainApp) {
      const mod = await import('../server.ts');
      cachedMainApp = mod.default || mod.app;
    }
    return cachedMainApp(req, res);
  } catch (err: any) {
    console.error('[Vercel API Handler] Failed to load main Express app:', err);
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.statusCode = 500;
      res.end(
        JSON.stringify({
          success: false,
          code: err?.code || 'serverless_bootstrap_error',
          error: err?.message || 'Internal server module failed to initialize.'
        })
      );
    }
  }
}
