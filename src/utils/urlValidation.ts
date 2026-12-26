import type { Institution } from '../types/institution.ts';

export type InstitutionUrlKind = 'official' | 'admissions' | 'application' | 'student' | 'catalogue' | 'helpdesk';

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl: string;
  errors: string[];
  warnings: string[];
}

export interface InstitutionUrlAuditIssue {
  field: string;
  severity: 'error' | 'warning';
  message: string;
  url?: string;
}

export interface InstitutionUrlAuditReport {
  institutionId: string;
  institutionName: string;
  shortName: string;
  hasErrors: boolean;
  hasWarnings: boolean;
  issues: InstitutionUrlAuditIssue[];
}

const BLOCKED_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '169.254.169.254',
  'metadata.google.internal'
]);

const PRIVATE_IP_PATTERNS = [
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/,
  /^192\.168\.\d{1,3}\.\d{1,3}$/,
  /^169\.254\.\d{1,3}\.\d{1,3}$/
];

const REDIRECT_OR_SHORTENER_HOSTS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'rebrand.ly'
]);

const PORTAL_ONLY_SUBDOMAIN_PREFIXES = ['app.', 'apps.', 'portal.', 'sts.', 'sis.', 'sip.', 'apply.', 'applyonline.', 'admission.', 'admissions.', 'register.', 'student.', 'students.', 'ienabler.', 'records.', 'ucm.'];

export function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (BLOCKED_HOSTS.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  return PRIVATE_IP_PATTERNS.some((re) => re.test(host));
}

/**
 * Sanitizes an external URL before rendering it in an `<a href>`.
 * Rejects dangerous protocols (`javascript:`, `data:`, `vbscript:`, etc.) and private hosts.
 */
export function getSafeExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Reject dangerous or non-web schemes immediately
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    if (isPrivateOrLocalHostname(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Formats a clean human-readable display string from an external URL.
 */
export function formatUrlDisplayLabel(raw?: string | null): string {
  const safe = getSafeExternalUrl(raw);
  if (!safe) return '';
  try {
    const u = new URL(safe);
    const host = u.hostname.replace(/^www\./i, '');
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, '');
    return `${host}${path}`;
  } catch {
    return safe.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');
  }
}

/**
 * Validates an institutional URL according to its role (official website vs admissions/student portal).
 */
export function validateInstitutionUrl(
  raw: string | undefined | null,
  kind: InstitutionUrlKind,
  options?: { required?: boolean }
): UrlValidationResult {
  const trimmed = (raw || '').trim();
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!trimmed) {
    if (options?.required) {
      errors.push('URL is required.');
    }
    return { valid: errors.length === 0, normalizedUrl: '', errors, warnings };
  }

  if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) {
    errors.push('Unsupported or unsafe URL scheme.');
    return { valid: false, normalizedUrl: trimmed, errors, warnings };
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    errors.push('URL must start with https:// (or http://).');
    return { valid: false, normalizedUrl: trimmed, errors, warnings };
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    errors.push('Malformed URL syntax.');
    return { valid: false, normalizedUrl: trimmed, errors, warnings };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.') || /\s/.test(trimmed)) {
    errors.push('Invalid domain name.');
  }
  if (isPrivateOrLocalHostname(host)) {
    errors.push('Localhost or private network addresses are not permitted.');
  }
  if (parsed.username || parsed.password) {
    errors.push('URLs must not contain embedded credentials.');
  }

  if (parsed.protocol === 'http:') {
    warnings.push('Uses insecure HTTP instead of HTTPS.');
  }

  if (/^www\.(app|apps|portal|apply|admissions)\./i.test(host)) {
    errors.push(`Invalid combined subdomain prefix in "${host}" (remove "www." before portal subdomain).`);
  }

  if (REDIRECT_OR_SHORTENER_HOSTS.has(host)) {
    warnings.push('Shortened or redirect domain detected; use direct institutional domain.');
  }

  if (kind === 'official') {
    const matchedPortalSub = PORTAL_ONLY_SUBDOMAIN_PREFIXES.find((prefix) => host.startsWith(prefix));
    if (matchedPortalSub) {
      warnings.push(`Official website uses portal subdomain "${matchedPortalSub}" instead of main institutional domain.`);
    }
    if (/\/(portal|login|auth|apply|application)(\/|$)/i.test(parsed.pathname)) {
      warnings.push('Official website points to a portal or login path instead of the main homepage.');
    }
  }

  // Normalize trailing slash only on root URL
  const normalizedUrl =
    parsed.pathname === '/' && !parsed.search && !parsed.hash
      ? `${parsed.protocol}//${parsed.host}`
      : parsed.toString();

  return {
    valid: errors.length === 0,
    normalizedUrl,
    errors,
    warnings
  };
}

/**
 * Audits all URL fields on a single Institution record and checks for duplicates across the registry.
 */
export function auditInstitutionUrls(
  institution: Institution,
  allInstitutions: Institution[] = []
): InstitutionUrlAuditReport {
  const issues: InstitutionUrlAuditIssue[] = [];

  const checkField = (
    fieldName: string,
    value: string | undefined,
    kind: InstitutionUrlKind,
    required: boolean
  ) => {
    const res = validateInstitutionUrl(value, kind, { required });
    res.errors.forEach((msg) =>
      issues.push({ field: fieldName, severity: 'error', message: msg, url: value })
    );
    res.warnings.forEach((msg) =>
      issues.push({ field: fieldName, severity: 'warning', message: msg, url: value })
    );
  };

  checkField('officialWebsiteUrl', institution.officialWebsiteUrl, 'official', true);
  checkField('admissionsPageUrl', institution.admissionsPageUrl, 'admissions', true);
  checkField('applicationPortalUrl', institution.applicationPortalUrl, 'application', true);
  if (institution.studentPortalUrl) {
    checkField('studentPortalUrl', institution.studentPortalUrl, 'student', false);
  }
  if (institution.programmesCatalogueUrl) {
    checkField('programmesCatalogueUrl', institution.programmesCatalogueUrl, 'catalogue', false);
  }
  if (institution.contact?.helpdesk) {
    checkField('contact.helpdesk', institution.contact.helpdesk, 'helpdesk', false);
  }

  // Check for duplicate officialWebsiteUrl across distinct institutions
  const normOfficial = getSafeExternalUrl(institution.officialWebsiteUrl)?.replace(/\/+$/, '').toLowerCase();
  if (normOfficial) {
    const dup = allInstitutions.find(
      (other) =>
        other.id !== institution.id &&
        getSafeExternalUrl(other.officialWebsiteUrl)?.replace(/\/+$/, '').toLowerCase() === normOfficial
    );
    if (dup) {
      issues.push({
        field: 'officialWebsiteUrl',
        severity: 'warning',
        message: `Official website duplicates ${dup.shortName} (${dup.name}).`,
        url: institution.officialWebsiteUrl
      });
    }
  }

  // Check if officialWebsiteUrl accidentally equals studentPortalUrl
  const normStudent = getSafeExternalUrl(institution.studentPortalUrl)?.replace(/\/+$/, '').toLowerCase();
  if (normOfficial && normStudent && normOfficial === normStudent) {
    issues.push({
      field: 'officialWebsiteUrl',
      severity: 'error',
      message: 'Official website URL must be distinct from the student portal URL.',
      url: institution.officialWebsiteUrl
    });
  }

  // Audit cycle-specific portal URLs
  for (const cycle of institution.admissionCycles || []) {
    const res = validateInstitutionUrl(cycle.applicationPortalUrl, 'application', { required: true });
    res.errors.forEach((msg) =>
      issues.push({
        field: `admissionCycles.${cycle.id}.applicationPortalUrl`,
        severity: 'error',
        message: msg,
        url: cycle.applicationPortalUrl
      })
    );
  }

  return {
    institutionId: institution.id,
    institutionName: institution.name,
    shortName: institution.shortName,
    hasErrors: issues.some((i) => i.severity === 'error'),
    hasWarnings: issues.some((i) => i.severity === 'warning'),
    issues
  };
}
