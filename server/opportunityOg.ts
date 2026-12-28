import { VERIFIED_REAL_SCHOLARSHIPS } from '../src/data/verifiedOpportunities.ts';
import { VERIFIED_REAL_JOBS_AND_INTERNSHIPS } from '../src/data/verifiedJobsAndInternships.ts';
import { VERIFIED_REAL_COMPETITIONS } from '../src/data/verifiedCompetitions.ts';
import { VERIFIED_EXPANDED_OPPORTUNITIES } from '../src/data/verifiedExpandedOpportunities.ts';
import { GLOBAL_OPPORTUNITIES } from '../src/data/globalOpportunities.ts';
import { isSafeCoverImageUrl } from '../src/utils/coverImageValidation.ts';
import {
  readCollectionFromFirestore,
  readOpportunityBySlugFromFirestore,
  stripPrivateFieldsForPublic
} from './publicFirestoreRest.ts';

export const DEFAULT_SITE_ORIGIN = 'https://www.opportunityghana.site';
export const DEFAULT_OG_IMAGE_PATH = '/icon-512.png';
export const DEFAULT_SITE_NAME = 'Opportunity Ghana';
export const DEFAULT_OPPORTUNITY_DESCRIPTION =
  'Discover verified scholarships, jobs, internships, fellowships, and career opportunities in Ghana and worldwide on Opportunity Ghana.';

const STATIC_EXT_REGEX =
  /\.(js|mjs|cjs|css|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|json|webmanifest|xml|txt|map|pdf|mp4|webm|avif)$/i;

const BUNDLED_VERIFIED_OPPORTUNITIES: any[] = [
  ...VERIFIED_REAL_SCHOLARSHIPS,
  ...VERIFIED_REAL_JOBS_AND_INTERNSHIPS,
  ...VERIFIED_REAL_COMPETITIONS,
  ...VERIFIED_EXPANDED_OPPORTUNITIES,
  ...GLOBAL_OPPORTUNITIES
];

// Lightweight in-memory cache used only when the targeted composite Firestore REST query needs a collection fallback
let cachedPublicOpps: { items: Record<string, any>[]; expiresAt: number } | null = null;
const PUBLIC_OPPS_CACHE_TTL_MS = 60_000;

export interface OpportunityOgMeta {
  documentTitle: string;
  ogTitle: string;
  description: string;
  url: string;
  imageUrl: string;
  imageAlt: string;
  imageType?: string;
  isFallbackImage: boolean;
  type: 'article';
  siteName: string;
  twitterCard: 'summary_large_image';
}

export interface HeaderLike {
  host?: string | string[];
  'x-forwarded-host'?: string | string[];
  'x-forwarded-proto'?: string | string[];
}

function getSingleHeader(val: string | string[] | undefined): string {
  if (!val) return '';
  const raw = Array.isArray(val) ? val[0] : val;
  return String(raw || '').split(',')[0].trim();
}

export function escapeHtmlAttr(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function decodeHtmlEntitiesBasic(value: string): string {
  return String(value ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

export function stripHtmlAndNormalize(value: unknown): string {
  if (typeof value !== 'string') return '';
  const withoutTags = value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const decoded = decodeHtmlEntitiesBasic(withoutTags);
  return decoded
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`#>~]+/g, ' ')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateDescription(value: unknown, maxLength = 160): string {
  const clean = stripHtmlAndNormalize(value);
  if (!clean) return DEFAULT_OPPORTUNITY_DESCRIPTION;
  if (clean.length <= maxLength) return clean;
  const sliced = clean.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace >= Math.floor(maxLength * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${base.replace(/[,;:.!?\-\u2013\u2014]+$/, '').trim()}...`;
}

export function isLocalHost(host: string): boolean {
  const clean = host.toLowerCase().trim();
  return (
    clean.startsWith('localhost') ||
    clean.startsWith('127.0.0.1') ||
    clean.startsWith('0.0.0.0') ||
    clean.startsWith('[::1]')
  );
}

export function resolveCanonicalOrigin(headers?: HeaderLike): string {
  const forwardedHost = getSingleHeader(headers?.['x-forwarded-host']);
  const host = forwardedHost || getSingleHeader(headers?.host);
  const forwardedProto = getSingleHeader(headers?.['x-forwarded-proto']).toLowerCase();

  if (host && !host.includes('0.0.0.0') && /^[a-zA-Z0-9.:[\]-]+$/.test(host)) {
    if (isLocalHost(host)) {
      const proto = forwardedProto === 'https' ? 'https' : 'http';
      return `${proto}://${host}`;
    }
    // Always emit HTTPS canonical URLs on non-local hosts for Facebook/WhatsApp crawlers
    return `https://${host}`;
  }

  const configured = (process.env.APP_URL || process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return `${parsed.protocol}//${parsed.host}`;
      }
    } catch {}
  }

  return DEFAULT_SITE_ORIGIN;
}

export function extractCleanImageUrl(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length > 0 && trimmed !== 'null' && trimmed !== 'undefined' ? trimmed : undefined;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const raw = obj.url || obj.imageUrl || obj.src || '';
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      return trimmed.length > 0 && trimmed !== 'null' && trimmed !== 'undefined' ? trimmed : undefined;
    }
  }
  return undefined;
}

function getPathnameFromUrlOrPath(raw: string): string {
  try {
    if (/^https?:\/\//i.test(raw)) {
      return new URL(raw).pathname;
    }
    return raw.split(/[?#]/)[0] || '';
  } catch {
    return raw.split(/[?#]/)[0] || '';
  }
}

export function isSocialCrawlerCompatibleImage(rawUrl: string): boolean {
  const pathname = getPathnameFromUrlOrPath(rawUrl).toLowerCase();
  // Facebook, WhatsApp, and X/Twitter crawlers do not render SVG images in link previews
  if (pathname.endsWith('.svg') || pathname.endsWith('.svgz')) return false;
  return true;
}

export function detectOgImageMimeType(rawUrl: string): string | undefined {
  const pathname = getPathnameFromUrlOrPath(rawUrl).toLowerCase();
  if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
  if (pathname.endsWith('.png')) return 'image/png';
  if (pathname.endsWith('.webp')) return 'image/webp';
  if (pathname.endsWith('.gif')) return 'image/gif';
  return undefined;
}

function resolveCandidateImageUrl(rawCandidate: unknown, origin: string): string | null {
  const extracted = extractCleanImageUrl(rawCandidate);
  if (!extracted) return null;
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(extracted)) return null;

  // Root-relative local asset (e.g., /images/categories/fellowships.jpg)
  if (extracted.startsWith('/') && !extracted.startsWith('//')) {
    if (extracted.includes('..') || extracted.includes('\\')) return null;
    if (!isSocialCrawlerCompatibleImage(extracted)) return null;
    try {
      const normalized = new URL(extracted, origin);
      if (normalized.protocol !== 'https:' && normalized.protocol !== 'http:') return null;
      return normalized.toString();
    } catch {
      return null;
    }
  }

  // Protocol-relative URL -> upgrade to HTTPS
  const candidate = extracted.startsWith('//') ? `https:${extracted}` : extracted;

  // Strict HTTPS check for all external URLs (including Cloudflare R2 public URLs)
  const check = isSafeCoverImageUrl(candidate);
  if (!check.ok || !check.value) return null;
  if (!isSocialCrawlerCompatibleImage(check.value)) return null;
  return check.value;
}

export function resolveOpportunityOgImage(
  opportunity: Record<string, any> | null | undefined,
  origin: string
): { imageUrl: string; isFallback: boolean; imageType?: string } {
  const fallbackUrl = `${origin.replace(/\/+$/, '')}${DEFAULT_OG_IMAGE_PATH}`;
  if (opportunity) {
    const candidates = [opportunity.approvedImageUrl, opportunity.imageUrl];
    for (const candidate of candidates) {
      const resolved = resolveCandidateImageUrl(candidate, origin);
      if (resolved) {
        return {
          imageUrl: resolved,
          isFallback: false,
          imageType: detectOgImageMimeType(resolved)
        };
      }
    }
  }
  return {
    imageUrl: fallbackUrl,
    isFallback: true,
    imageType: 'image/png'
  };
}

export function isPubliclyVisibleOpportunity(opp: Record<string, any> | null | undefined): boolean {
  if (!opp || typeof opp !== 'object') return false;
  if (opp.status !== 'published' && opp.status !== 'closed') return false;
  if (opp.submissionStatus === 'pending' || opp.submissionStatus === 'rejected') return false;
  return true;
}

export function normalizeOpportunitySlugParam(rawSlug: unknown): string | null {
  if (typeof rawSlug !== 'string') return null;
  let decoded = rawSlug;
  try {
    decoded = decodeURIComponent(rawSlug);
  } catch {
    return null;
  }
  const clean = decoded.trim();
  if (!clean) return null;
  if (clean.toLowerCase() === 'submit') return null;
  if (clean.includes('/') || clean.includes('\\') || clean.includes('..') || clean.length > 200) {
    return null;
  }
  if (STATIC_EXT_REGEX.test(clean)) return null;
  return clean;
}

function findMatchingOppInList(list: Iterable<any>, key: string): Record<string, any> | null {
  const lowerKey = key.toLowerCase();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const itemSlug = typeof item.slug === 'string' ? item.slug.trim().toLowerCase() : '';
    const itemId = typeof item.id === 'string' ? item.id.trim().toLowerCase() : '';
    if ((itemSlug && itemSlug === lowerKey) || (itemId && itemId === lowerKey)) {
      if (isPubliclyVisibleOpportunity(item)) {
        return item;
      }
    }
  }
  return null;
}

export async function findPublicOpportunityBySlug(
  rawSlug: string,
  sources?: {
    diskPublishedOpps?: Iterable<any>;
    initialVerifiedOpps?: any[];
    skipFirestore?: boolean;
  }
): Promise<Record<string, any> | null> {
  const cleanSlug = normalizeOpportunitySlugParam(rawSlug);
  if (!cleanSlug) return null;

  let matched: Record<string, any> | null = null;

  // 1. Live Firestore lookup (picks up newly published items and admin-updated Cloudflare R2 cover images)
  if (!sources?.skipFirestore) {
    const targeted = await readOpportunityBySlugFromFirestore(cleanSlug, {
      publicStatuses: ['published', 'closed']
    });
    if (targeted.ok && targeted.item) {
      matched = targeted.item;
    } else if (targeted.needsFallback) {
      const now = Date.now();
      let items: Record<string, any>[] = [];
      if (cachedPublicOpps && cachedPublicOpps.expiresAt > now) {
        items = cachedPublicOpps.items;
      } else {
        const scan = await readCollectionFromFirestore('opportunities', {
          publicStatuses: ['published', 'closed'],
          includeUnpublished: false
        });
        if (scan.ok) {
          items = scan.items;
          cachedPublicOpps = { items, expiresAt: now + PUBLIC_OPPS_CACHE_TTL_MS };
        }
      }
      matched = findMatchingOppInList(items, cleanSlug);
    }
  }

  // 2. Disk-persisted published opportunities (Express / Node server)
  if (!matched && sources?.diskPublishedOpps) {
    matched = findMatchingOppInList(sources.diskPublishedOpps, cleanSlug);
  }

  // 3. Bundled verified opportunities catalog
  if (!matched) {
    const fallbackList = sources?.initialVerifiedOpps || BUNDLED_VERIFIED_OPPORTUNITIES;
    matched = findMatchingOppInList(fallbackList, cleanSlug);
  }

  if (!matched || !isPubliclyVisibleOpportunity(matched)) {
    return null;
  }

  return stripPrivateFieldsForPublic(matched);
}

export function buildOpportunityMetaTagsData(
  opportunity: Record<string, any>,
  requestedSlug: string,
  origin: string
): OpportunityOgMeta {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const title = stripHtmlAndNormalize(opportunity.title) || DEFAULT_SITE_NAME;
  const rawDescription =
    opportunity.summary ||
    opportunity.description ||
    opportunity.overview ||
    opportunity.eligibilitySummary ||
    DEFAULT_OPPORTUNITY_DESCRIPTION;
  const description = truncateDescription(rawDescription, 160);
  const canonicalSlug =
    (typeof opportunity.slug === 'string' && opportunity.slug.trim()) || requestedSlug.trim();
  const url = `${cleanOrigin}/opportunities/${encodeURIComponent(canonicalSlug)}`;
  const { imageUrl, isFallback, imageType } = resolveOpportunityOgImage(opportunity, cleanOrigin);

  return {
    documentTitle: title === DEFAULT_SITE_NAME ? DEFAULT_SITE_NAME : `${title} | ${DEFAULT_SITE_NAME}`,
    ogTitle: title,
    description,
    url,
    imageUrl,
    imageAlt: title,
    imageType,
    isFallbackImage: isFallback,
    type: 'article',
    siteName: DEFAULT_SITE_NAME,
    twitterCard: 'summary_large_image'
  };
}

export function renderOpportunityMetaTagsBlock(meta: OpportunityOgMeta): string {
  const lines = [
    `<title>${escapeHtmlAttr(meta.documentTitle)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(meta.url)}" />`,
    `<!-- Dynamic Open Graph & Twitter Card Metadata -->`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(meta.siteName)}" />`,
    `<meta property="og:type" content="${escapeHtmlAttr(meta.type)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(meta.ogTitle)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(meta.url)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(meta.imageUrl)}" />`
  ];

  if (meta.imageUrl.startsWith('https://')) {
    lines.push(`<meta property="og:image:secure_url" content="${escapeHtmlAttr(meta.imageUrl)}" />`);
  }
  if (meta.imageType) {
    lines.push(`<meta property="og:image:type" content="${escapeHtmlAttr(meta.imageType)}" />`);
  }
  lines.push(`<meta property="og:image:alt" content="${escapeHtmlAttr(meta.imageAlt)}" />`);
  lines.push(`<meta name="twitter:card" content="${escapeHtmlAttr(meta.twitterCard)}" />`);
  lines.push(`<meta name="twitter:title" content="${escapeHtmlAttr(meta.ogTitle)}" />`);
  lines.push(`<meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`);
  lines.push(`<meta name="twitter:image" content="${escapeHtmlAttr(meta.imageUrl)}" />`);
  lines.push(`<meta name="twitter:image:alt" content="${escapeHtmlAttr(meta.imageAlt)}" />`);

  return lines.map((line) => `    ${line}`).join('\n');
}

function stripExistingSocialAndSeoTags(html: string): string {
  return html
    .replace(/\s*<!--\s*Open Graph\s*(?:&|&amp;)\s*Social Cards\s*-->/gi, '')
    .replace(/\s*<!--\s*Dynamic Open Graph\s*(?:&|&amp;)\s*Twitter Card Metadata\s*-->/gi, '')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\b[^>]*\bname\s*=\s*(?:"description"|'description')[^>]*\/?>/gi, '')
    .replace(/<link\b[^>]*\brel\s*=\s*(?:"canonical"|'canonical')[^>]*\/?>/gi, '')
    .replace(/<meta\b[^>]*\bproperty\s*=\s*(?:"og:[^"]*"|'og:[^']*')[^>]*\/?>/gi, '')
    .replace(/<meta\b[^>]*\bname\s*=\s*(?:"twitter:[^"]*"|'twitter:[^']*')[^>]*\/?>/gi, '');
}

export function injectOpportunityMetaTags(html: string, meta: OpportunityOgMeta): string {
  const cleaned = stripExistingSocialAndSeoTags(html);
  const metaBlock = renderOpportunityMetaTagsBlock(meta);
  if (/<\/head>/i.test(cleaned)) {
    return cleaned.replace(/<\/head>/i, `${metaBlock}\n  </head>`);
  }
  return `${metaBlock}\n${cleaned}`;
}

export async function renderOpportunityHtmlPage(options: {
  html: string;
  slug: string;
  headers?: HeaderLike;
  diskPublishedOpps?: Iterable<any>;
  initialVerifiedOpps?: any[];
}): Promise<{ html: string; found: boolean; meta?: OpportunityOgMeta }> {
  const cleanSlug = normalizeOpportunitySlugParam(options.slug);
  if (!cleanSlug) {
    return { html: options.html, found: false };
  }

  const opportunity = await findPublicOpportunityBySlug(cleanSlug, {
    diskPublishedOpps: options.diskPublishedOpps,
    initialVerifiedOpps: options.initialVerifiedOpps
  });

  if (!opportunity) {
    return { html: options.html, found: false };
  }

  const origin = resolveCanonicalOrigin(options.headers);
  const meta = buildOpportunityMetaTagsData(opportunity, cleanSlug, origin);
  return {
    html: injectOpportunityMetaTags(options.html, meta),
    found: true,
    meta
  };
}
