import type { Resource } from '../types/database.ts';
import { VERIFIED_REAL_RESOURCES } from './verifiedResources.ts';
import { ALL_COURSES } from './courses/index.ts';

// Legacy ID canonical aliases mapping: maps historic or variant course IDs to canonical identifiers
export const LEGACY_RESOURCE_ID_MAP: Record<string, string> = {
  'res-cisco-intro-cybersecurity': 'course-cisco-intro-cybersecurity',
  'res-yale-financial-markets': 'course-yale-financial-markets',
  'res-aws-cloud-practitioner': 'course-aws-cloud-practitioner',
  'res-openlearn-leadership': 'course-openlearn-leadership',
  'res-google-data-analytics': 'res-google-data-analytics-cert',
  'res-google-cybersecurity': 'res-google-cybersecurity-cert',
  'res-google-project-management': 'res-google-project-management-cert',
  'course-google-data-analytics': 'res-google-data-analytics-cert',
  'course-google-cybersecurity': 'res-google-cybersecurity-cert',
  'course-google-project-management': 'res-google-project-management-cert',
  'course-freecodecamp-python': 'course-python-bootcamp-free'
};

function normalizeEnrollmentUrl(url?: string): string {
  if (!url) return '';
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

function buildDeduplicatedResources(): Resource[] {
  const seenIds = new Set<string>();
  const seenSlugs = new Set<string>();
  const seenUrls = new Set<string>();
  const result: Resource[] = [];

  for (const item of [...VERIFIED_REAL_RESOURCES, ...ALL_COURSES]) {
    if (!item || !item.id) continue;
    const canonicalId = LEGACY_RESOURCE_ID_MAP[item.id] || item.id;
    const normalizedSlug = (item.slug || '').trim().toLowerCase();
    const normalizedUrl = normalizeEnrollmentUrl(item.enrollmentUrl);

    if (seenIds.has(canonicalId)) continue;
    if (normalizedSlug && seenSlugs.has(normalizedSlug)) continue;
    if (normalizedUrl && seenUrls.has(normalizedUrl)) continue;

    seenIds.add(canonicalId);
    if (normalizedSlug) seenSlugs.add(normalizedSlug);
    if (normalizedUrl) seenUrls.add(normalizedUrl);
    result.push(canonicalId !== item.id ? { ...item, id: canonicalId } : item);
  }

  return result;
}

/**
 * Combined, deduplicated catalog of verified real courses and professional credentials
 * (VERIFIED_REAL_RESOURCES + ALL_COURSES).
 */
export const ALL_VERIFIED_INITIAL_RESOURCES: Resource[] = buildDeduplicatedResources();
