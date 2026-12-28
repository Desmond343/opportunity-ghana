import fs from 'fs';
import path from 'path';
import express from 'express';
import { googleSheetsRouter } from './googleSheetsRouter.ts';
import {
  normalizeOpportunitySlugParam,
  renderOpportunityHtmlPage,
  resolveCanonicalOrigin
} from './opportunityOg.ts';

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

let cachedHtmlTemplate: { html: string; expiresAt: number } | null = null;
const HTML_TEMPLATE_CACHE_TTL_MS = 5 * 60_000;

async function loadBaseSpaHtmlTemplate(origin: string): Promise<string | null> {
  const now = Date.now();
  if (cachedHtmlTemplate && cachedHtmlTemplate.expiresAt > now) {
    return cachedHtmlTemplate.html;
  }

  // 1. Local built SPA template (when bundled with serverless output)
  const diskCandidates = [
    path.resolve(process.cwd(), 'dist', 'index.html'),
    path.resolve(process.cwd(), 'index.html')
  ];
  for (const candidate of diskCandidates) {
    try {
      if (fs.existsSync(candidate)) {
        const html = fs.readFileSync(candidate, 'utf8');
        if (html && /<head\b/i.test(html)) {
          cachedHtmlTemplate = { html, expiresAt: now + HTML_TEMPLATE_CACHE_TTL_MS };
          return html;
        }
      }
    } catch {}
  }

  // 2. Fetch static /index.html directly from the same origin (never hits /opportunities/:slug rewrite)
  try {
    const resp = await fetch(`${origin.replace(/\/+$/, '')}/index.html`, {
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(4000)
    });
    if (resp.ok) {
      const html = await resp.text();
      if (html && /<head\b/i.test(html)) {
        cachedHtmlTemplate = { html, expiresAt: now + HTML_TEMPLATE_CACHE_TTL_MS };
        return html;
      }
    }
  } catch (err: any) {
    console.warn('[Vercel OG Preview] Failed to fetch /index.html template:', err?.message);
  }

  return null;
}

function extractOpportunitySlugForPreview(req: any, normalizedUrl: string): string | null {
  const [pathOnly, queryStr = ''] = normalizedUrl.split('?');
  const params = new URLSearchParams(queryStr);

  const rawOgParam =
    params.get('__og_slug') ||
    (typeof req.query?.__og_slug === 'string' ? req.query.__og_slug : '');
  if (rawOgParam) {
    return normalizeOpportunitySlugParam(rawOgParam);
  }

  if (pathOnly === '/api/opportunity-preview' || pathOnly === '/api/opportunity-preview/') {
    const qSlug =
      params.get('slug') || (typeof req.query?.slug === 'string' ? req.query.slug : '');
    if (qSlug) return normalizeOpportunitySlugParam(qSlug);
  }

  const directOppMatch = /^\/opportunities\/([^/?#]+)\/?$/.exec(pathOnly);
  if (directOppMatch) {
    return normalizeOpportunitySlugParam(directOppMatch[1]);
  }

  const originalHeaders = [
    getSingleHeader(req.headers?.['x-vercel-original-url']),
    getSingleHeader(req.headers?.['x-forwarded-uri']),
    getSingleHeader(req.headers?.['x-matched-path'])
  ];
  for (const h of originalHeaders) {
    const hPath = h.split('?')[0] || '';
    const m = /^\/opportunities\/([^/?#]+)\/?$/.exec(hPath);
    if (m) return normalizeOpportunitySlugParam(m[1]);
  }

  return null;
}

async function handleOpportunityPreviewRequest(req: any, res: any, slug: string) {
  const origin = resolveCanonicalOrigin(req.headers);
  const templateHtml = await loadBaseSpaHtmlTemplate(origin);

  if (!templateHtml) {
    // Safe fallback: redirect browsers back to static SPA HTML rather than returning a broken page
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.statusCode = 502;
    return res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Opportunity Ghana</title></head><body><p>Unable to load page template.</p></body></html>');
  }

  const rendered = await renderOpportunityHtmlPage({
    html: templateHtml,
    slug,
    headers: req.headers
  });

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader(
    'Cache-Control',
    rendered.found ? 'public, s-maxage=300, stale-while-revalidate=600' : 'public, s-maxage=60'
  );
  res.statusCode = 200;
  return res.end(rendered.html);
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

  const previewSlug = extractOpportunitySlugForPreview(req, normalizedUrl);
  if (
    previewSlug ||
    pathOnly === '/api/opportunity-preview' ||
    pathOnly === '/api/opportunity-preview/' ||
    req.url.includes('__og_slug=')
  ) {
    const safeSlug = previewSlug || '';
    if (!safeSlug) {
      const origin = resolveCanonicalOrigin(req.headers);
      const html = await loadBaseSpaHtmlTemplate(origin);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'public, s-maxage=60');
      res.statusCode = 200;
      return res.end(html || '<!doctype html><html><head><title>Opportunity Ghana</title></head><body></body></html>');
    }
    return handleOpportunityPreviewRequest(req, res, safeSlug);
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
