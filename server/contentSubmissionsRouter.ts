import express from 'express';
import crypto from 'crypto';
import { requireAdminOrEditor, requireAuth, type AuthenticatedRequest } from './authMiddleware.ts';
import { OPPORTUNITY_CATEGORIES, RESOURCE_CATEGORIES, SKILL_CATEGORIES } from '../src/data/categories.ts';
import { getSafeExternalUrl } from '../src/utils/urlValidation.ts';
import {
  isOwnedContentCoverPath,
  isOwnedPendingR2Path,
  isSafeCoverImageUrl,
  sanitizeImageFileName
} from '../src/utils/coverImageValidation.ts';
import {
  computeSubmissionFieldChanges,
  extractSubmissionSnapshot,
  getAllowedCorrectionFieldKeys
} from '../src/utils/submissionDiff.ts';
import {
  OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN,
  mapOpportunitySubmissionToCanonicalFields,
  parseOpportunityAdditionalInfo
} from '../src/utils/opportunityCategorySchema.ts';
import {
  RESOURCE_ADDITIONAL_INFO_MAX_LEN,
  mapResourceSubmissionToCanonicalFields,
  parseResourceAdditionalInfo
} from '../src/utils/resourceTypeSchema.ts';
import {
  SUBMISSION_MANUAL_VERSION,
  CONTENT_SUBMISSION_TYPES,
  CONTENT_SUBMISSION_STATUSES,
  CONTENT_SKILL_LEVELS,
  computeContentSubmissionMetrics,
  checkDuplicateSubmissionInFirestore,
  createContentSubmissionInFirestore,
  listContentSubmissionsFromFirestore,
  getContentSubmissionByIdFromFirestore,
  listUserContentSubmissionsFromFirestore,
  getContentSubmissionForUserFromFirestore,
  updateContentSubmissionInFirestore,
  deleteContentSubmissionFromFirestore,
  writePublishedEntityToFirestore,
  normalizeTitleForDuplicateCheck,
  normalizeUrlForDuplicateCheck,
  type ContentSubmissionType,
  type ContentSubmissionStatus,
  type ContentSkillLevel,
  type ContentSubmissionRecord
} from './contentSubmissionsStore.ts';
import {
  createSubmissionNotification,
  getPublishedActionUrl,
  type SubmissionNotificationType
} from './notificationsStore.ts';

const ALLOWED_OPPORTUNITY_CATEGORIES = new Set(OPPORTUNITY_CATEGORIES.map((c) => c.name));
const ALLOWED_RESOURCE_CATEGORIES = new Set(RESOURCE_CATEGORIES);
const ALLOWED_SKILL_CATEGORIES = new Set(SKILL_CATEGORIES.filter((c) => c !== 'All Categories'));

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_ID_REGEX = /^sub_(opp|res|skl)_[a-zA-Z0-9_-]{6,80}$/;

// Sliding-window IP rate limiter (6 submissions per 10 minutes per IP)
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 6;
const rateLimitMap = new Map<string, number[]>();

// Short-lived in-memory duplicate guard (prevents rapid double submits when Admin SDK is uncredentialed)
const RECENT_FINGERPRINT_TTL_MS = 60 * 60 * 1000;
const recentFingerprints = new Map<string, number>();

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateLimitMap.get(clientKey) || []).filter((t) => t > windowStart);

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

function pruneRecentFingerprints(now: number) {
  if (recentFingerprints.size > 5000) {
    for (const [k, ts] of recentFingerprints.entries()) {
      if (now - ts > RECENT_FINGERPRINT_TTL_MS) {
        recentFingerprints.delete(k);
      }
    }
  }
}

function isRecentlySubmitted(contentType: ContentSubmissionType, title: string, primaryUrl?: string): boolean {
  const now = Date.now();
  pruneRecentFingerprints(now);
  const titleKey = `${contentType}:t:${normalizeTitleForDuplicateCheck(title)}`;
  const urlKey = primaryUrl ? `${contentType}:u:${normalizeUrlForDuplicateCheck(primaryUrl)}` : '';

  const tPrev = recentFingerprints.get(titleKey);
  if (tPrev && now - tPrev < RECENT_FINGERPRINT_TTL_MS) return true;
  if (urlKey) {
    const uPrev = recentFingerprints.get(urlKey);
    if (uPrev && now - uPrev < RECENT_FINGERPRINT_TTL_MS) return true;
  }
  return false;
}

function rememberFingerprint(contentType: ContentSubmissionType, title: string, primaryUrl?: string) {
  const now = Date.now();
  const titleKey = `${contentType}:t:${normalizeTitleForDuplicateCheck(title)}`;
  recentFingerprints.set(titleKey, now);
  if (primaryUrl) {
    recentFingerprints.set(`${contentType}:u:${normalizeUrlForDuplicateCheck(primaryUrl)}`, now);
  }
}

function getClientKey(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (rawIp || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
}

function sanitizeText(raw: unknown, maxLen: number, allowNewlines = false): string {
  if (typeof raw !== 'string') return '';
  let clean = allowNewlines
    ? raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    : raw.replace(/[\u0000-\u001F\u007F]/g, ' ');
  clean = clean.replace(/\r\n/g, '\n').trim();
  return clean.slice(0, maxLen);
}

function validateSafeUrl(raw: unknown, label: string, required: boolean): { ok: boolean; value?: string; error?: string } {
  const trimmed = sanitizeText(raw, 1000);
  if (!trimmed) {
    if (required) {
      return { ok: false, error: `${label} is required.` };
    }
    return { ok: true, value: undefined };
  }
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) {
    return { ok: false, error: `${label} uses an unsupported or unsafe URL scheme.` };
  }
  const safe = getSafeExternalUrl(trimmed);
  if (!safe) {
    return { ok: false, error: `${label} must be a valid public URL starting with https:// or http://.` };
  }
  return { ok: true, value: safe };
}

function parseBearerToken(req: express.Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !/^Bearer\s+/i.test(header)) return undefined;
  const token = header.replace(/^Bearer\s+/i, '').trim();
  return token || undefined;
}

function isValidIsoTimestamp(val: string): boolean {
  if (!val || val.length < 10 || val.length > 64) return false;
  const parsed = Date.parse(val);
  return Number.isFinite(parsed);
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 72) || 'listing';
}

function mapSubmissionLevelToSkillLevel(level?: ContentSkillLevel): 'Beginner' | 'Intermediate' | 'Advanced' {
  if (level === 'intermediate') return 'Intermediate';
  if (level === 'advanced') return 'Advanced';
  return 'Beginner';
}

function splitLines(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/\n+/)
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);
}

function parseRelatedSkillResources(raw?: string): Array<{ title: string; provider: string; url: string; isFree: boolean }> {
  if (!raw) return [];
  const results: Array<{ title: string; provider: string; url: string; isFree: boolean }> = [];
  for (const line of splitLines(raw)) {
    const urlMatch = line.match(/https?:\/\/[^\s)]+/i);
    const safeUrl = urlMatch ? getSafeExternalUrl(urlMatch[0]) : null;
    if (!safeUrl) continue;
    let label = line.replace(urlMatch![0], '').replace(/[-–:|]+$/g, '').trim();
    if (!label) {
      try {
        label = new URL(safeUrl).hostname.replace(/^www\./, '');
      } catch {
        label = 'Learning Resource';
      }
    }
    let provider = 'External Source';
    try {
      provider = new URL(safeUrl).hostname.replace(/^www\./, '');
    } catch {}
    results.push({ title: label.slice(0, 120), provider, url: safeUrl, isFree: true });
  }
  return results;
}

function getIdPrefix(contentType: ContentSubmissionType): string {
  if (contentType === 'opportunity') return 'sub_opp';
  if (contentType === 'resource') return 'sub_res';
  return 'sub_skl';
}

function isValidCategoryForType(contentType: ContentSubmissionType, category: string): boolean {
  if (contentType === 'opportunity') return ALLOWED_OPPORTUNITY_CATEGORIES.has(category);
  if (contentType === 'resource') return ALLOWED_RESOURCE_CATEGORIES.has(category);
  if (contentType === 'skill') return ALLOWED_SKILL_CATEGORIES.has(category);
  return false;
}

function appendHistoryEntry(
  existing: ContentSubmissionRecord['submissionHistory'],
  entry: {
    event: string;
    timestamp: string;
    actor?: string;
    note?: string;
    changedFields?: string[];
  }
) {
  const base = Array.isArray(existing) ? existing.slice() : [];
  const cleanEntry: {
    event: string;
    timestamp: string;
    actor?: string;
    note?: string;
    changedFields?: string[];
  } = {
    event: entry.event,
    timestamp: entry.timestamp
  };
  if (entry.actor) cleanEntry.actor = sanitizeText(entry.actor, 160);
  if (entry.note) cleanEntry.note = sanitizeText(entry.note, 500, true);
  if (entry.changedFields && entry.changedFields.length > 0) {
    cleanEntry.changedFields = entry.changedFields.slice(0, 20);
  }
  base.push(cleanEntry);
  return base.slice(-30);
}

function stripUnchangedCoverFields(
  fields: Record<string, string>,
  existing?: ContentSubmissionRecord
): Record<string, string> {
  if (!existing) return fields;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(fields)) {
    const prev = (existing as unknown as Record<string, unknown>)[key];
    // Skip no-op empty writes when field is already absent or empty
    if (value === '' && (prev === undefined || prev === null || prev === '')) {
      continue;
    }
    // Skip identical unchanged values so unrelated edits never enter affectedKeys()
    if (typeof prev === 'string' && prev === value) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

export function validateCoverImageUpdates(
  contentType: ContentSubmissionType,
  userId: string,
  submissionId: string,
  body: Record<string, any>,
  existing?: ContentSubmissionRecord,
  isCreate = false
): { ok: true; fields: Record<string, string> } | { ok: false; error: string } {
  const fields: Record<string, string> = {};

  if (body.removeImage === true) {
    return {
      ok: true,
      fields: {
        imageUrl: '',
        imageStorageKey: '',
        pendingImageKey: '',
        imageFileName: '',
        imageUploadedAt: ''
      }
    };
  }

  const hasAnyImageProp =
    body.imageUrl !== undefined ||
    body.imageStorageKey !== undefined ||
    body.pendingImageKey !== undefined ||
    body.imageFileName !== undefined ||
    body.imageUploadedAt !== undefined;

  if (!hasAnyImageProp) {
    return { ok: true, fields };
  }

  const rawUrl = body.imageUrl;
  const rawKey = body.imageStorageKey;
  const rawPending = typeof body.pendingImageKey === 'string' ? body.pendingImageKey.trim() : '';

  // Explicit empty string clears the cover image ONLY when no pending replacement image is attached
  if (rawUrl === '' && (rawKey === undefined || rawKey === '') && !rawPending) {
    return {
      ok: true,
      fields: {
        imageUrl: '',
        imageStorageKey: '',
        pendingImageKey: '',
        imageFileName: '',
        imageUploadedAt: ''
      }
    };
  }

  if (rawUrl !== undefined) {
    const check = isSafeCoverImageUrl(rawUrl);
    if (!check.ok) {
      return { ok: false, error: check.error || 'Invalid cover image URL.' };
    }
    if (check.value) {
      fields.imageUrl = check.value;
    } else if (rawUrl === '') {
      fields.imageUrl = '';
    }
  }

  if (rawKey !== undefined) {
    const keyTrimmed = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (keyTrimmed === '') {
      fields.imageStorageKey = '';
    } else {
      const matchesExisting =
        !isCreate && existing?.imageStorageKey && existing.imageStorageKey === keyTrimmed;
      if (!matchesExisting && !isOwnedContentCoverPath(keyTrimmed, contentType, userId)) {
        return {
          ok: false,
          error: 'Cover image storage path is invalid or does not belong to your account.'
        };
      }
      fields.imageStorageKey = keyTrimmed;
    }
  }

  // Validate private Cloudflare R2 pending upload key (never requires a public imageUrl)
  if (body.pendingImageKey !== undefined) {
    const pendingTrimmed = typeof body.pendingImageKey === 'string' ? body.pendingImageKey.trim() : '';
    if (pendingTrimmed === '') {
      fields.pendingImageKey = '';
    } else {
      const matchesExistingPending =
        !isCreate && existing?.pendingImageKey && existing.pendingImageKey === pendingTrimmed;
      if (!matchesExistingPending && !isOwnedPendingR2Path(pendingTrimmed, userId, submissionId)) {
        return {
          ok: false,
          error: 'Pending cover image does not belong to this submission or account.'
        };
      }
      fields.pendingImageKey = pendingTrimmed;
    }
  }

  // Require an HTTPS imageUrl if a new public storage key is attached (not required for pending private R2 uploads)
  if (fields.imageStorageKey && !fields.imageUrl && !existing?.imageUrl) {
    return { ok: false, error: 'A valid cover image URL is required with the uploaded image.' };
  }

  if (body.imageFileName !== undefined) {
    fields.imageFileName = sanitizeImageFileName(body.imageFileName);
  }

  if (body.imageUploadedAt !== undefined) {
    const ts = sanitizeText(body.imageUploadedAt, 64);
    if (ts && !isValidIsoTimestamp(ts)) {
      return { ok: false, error: 'Invalid cover image upload timestamp.' };
    }
    fields.imageUploadedAt = ts;
  }

  return { ok: true, fields };
}

/**
 * Validates editable content fields for contributor draft save (strict=false) or resubmission (strict=true).
 * Never accepts status, ownership, or admin/review fields.
 */
export function buildValidatedContributorUpdates(
  contentType: ContentSubmissionType,
  userId: string,
  body: Record<string, any>,
  existing: ContentSubmissionRecord,
  strict: boolean
): { ok: true; updates: Record<string, any> } | { ok: false; error: string } {
  const updates: Record<string, any> = {};

  if (body.title !== undefined || strict) {
    const title = sanitizeText(body.title ?? existing.title, 200);
    if (strict && title.length < 3) {
      return { ok: false, error: `${contentType === 'skill' ? 'Skill name' : 'Title'} is required (at least 3 characters).` };
    }
    if (title.length >= 2) {
      updates.title = title;
    } else if (body.title !== undefined) {
      return { ok: false, error: `${contentType === 'skill' ? 'Skill name' : 'Title'} must be at least 2 characters.` };
    }
  }

  if (body.category !== undefined || strict) {
    const category = sanitizeText(body.category ?? existing.category, 120);
    if (strict || body.category !== undefined) {
      if (!isValidCategoryForType(contentType, category)) {
        return { ok: false, error: `Please select a valid category for your ${contentType} submission.` };
      }
      updates.category = category;
    }
  }

  if (body.description !== undefined || strict) {
    const description = sanitizeText(body.description ?? existing.description, 5000, true);
    if (strict && description.length < 20) {
      return { ok: false, error: 'Please provide a clear description (at least 20 characters).' };
    }
    if (description.length >= 15) {
      updates.description = description;
    } else if (body.description !== undefined) {
      return { ok: false, error: 'Description must be at least 15 characters.' };
    }
  }

  if (body.contributorEmail !== undefined) {
    const email = sanitizeText(body.contributorEmail, 254).toLowerCase();
    if (email && !EMAIL_REGEX.test(email)) {
      return { ok: false, error: 'Please enter a valid contact email address or leave it blank.' };
    }
    updates.contributorEmail = email;
  }

  if (body.contributorName !== undefined) {
    updates.contributorName = sanitizeText(body.contributorName, 160);
  }

  const coverCheck = validateCoverImageUpdates(contentType, userId, existing.id, body, existing, false);
  if (!coverCheck.ok) {
    return { ok: false, error: coverCheck.error };
  }
  Object.assign(updates, stripUnchangedCoverFields(coverCheck.fields, existing));

  if (contentType === 'opportunity') {
    const org = sanitizeText(body.organizationName !== undefined ? body.organizationName : existing.organizationName, 200);
    if (strict && org.length < 2) {
      return { ok: false, error: 'Please provide the organisation or provider offering this opportunity.' };
    }
    if (body.organizationName !== undefined || strict) updates.organizationName = org;

    const elig = sanitizeText(body.eligibilityRequirements !== undefined ? body.eligibilityRequirements : existing.eligibilityRequirements, 3000, true);
    if (strict && elig.length < 10) {
      return { ok: false, error: 'Please provide eligibility requirements (at least 10 characters).' };
    }
    if (body.eligibilityRequirements !== undefined || strict) updates.eligibilityRequirements = elig;

    const loc = sanitizeText(body.location !== undefined ? body.location : existing.location, 200);
    if (strict && loc.length < 2) {
      return { ok: false, error: 'Please specify the location or availability for this opportunity.' };
    }
    if (body.location !== undefined || strict) updates.location = loc;

    if (body.deadline !== undefined || strict) {
      updates.deadline = sanitizeText(body.deadline !== undefined ? body.deadline : existing.deadline, 120);
    }
    if (body.fundingType !== undefined || strict) {
      updates.fundingType = sanitizeText(body.fundingType !== undefined ? body.fundingType : existing.fundingType, 120);
    }
    if (body.fundingAmount !== undefined || strict) {
      updates.fundingAmount = sanitizeText(body.fundingAmount !== undefined ? body.fundingAmount : existing.fundingAmount, 160);
    }
    if (body.contactInfo !== undefined || strict) {
      updates.contactInfo = sanitizeText(body.contactInfo !== undefined ? body.contactInfo : existing.contactInfo, 300);
    }
    if (body.additionalInfo !== undefined) {
      const cleanAddInfo = sanitizeText(body.additionalInfo, OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN, true);
      if (cleanAddInfo) {
        const parsedExtra = parseOpportunityAdditionalInfo(cleanAddInfo);
        if (parsedExtra.extras.employerWebsite) {
          const empCheck = validateSafeUrl(parsedExtra.extras.employerWebsite, 'Employer website URL', false);
          if (!empCheck.ok) return { ok: false, error: empCheck.error || 'Invalid employer website URL.' };
        }
      }
      updates.additionalInfo = cleanAddInfo;
    }

    if (body.applicationUrl !== undefined || strict) {
      const appCheck = validateSafeUrl(
        body.applicationUrl !== undefined ? body.applicationUrl : existing.applicationUrl,
        'Official application URL',
        strict
      );
      if (!appCheck.ok) return { ok: false, error: appCheck.error || 'Invalid application URL.' };
      if (appCheck.value !== undefined) {
        updates.applicationUrl = appCheck.value;
        updates.primaryUrl = appCheck.value;
      } else if (body.applicationUrl !== undefined) {
        updates.applicationUrl = '';
      }
    }

    if (body.sourceUrl !== undefined || strict) {
      const srcCheck = validateSafeUrl(
        body.sourceUrl !== undefined ? body.sourceUrl : existing.sourceUrl,
        'Source or verification URL',
        strict
      );
      if (!srcCheck.ok) return { ok: false, error: srcCheck.error || 'Invalid source URL.' };
      if (srcCheck.value !== undefined) {
        updates.sourceUrl = srcCheck.value;
      } else if (body.sourceUrl !== undefined) {
        updates.sourceUrl = '';
      }
    }
  } else if (contentType === 'resource') {
    const src = sanitizeText(body.originalSource !== undefined ? body.originalSource : existing.originalSource, 300);
    if (strict && src.length < 2) {
      return { ok: false, error: 'Please provide the original source or attribution for this resource.' };
    }
    if (body.originalSource !== undefined || strict) updates.originalSource = src;

    if (body.intendedAudience !== undefined || strict) {
      updates.intendedAudience = sanitizeText(body.intendedAudience !== undefined ? body.intendedAudience : existing.intendedAudience, 500);
    }
    if (body.subjectOrTopic !== undefined || strict) {
      updates.subjectOrTopic = sanitizeText(body.subjectOrTopic !== undefined ? body.subjectOrTopic : existing.subjectOrTopic, 200);
    }
    if (body.additionalInfo !== undefined || strict) {
      const cleanAddInfo = sanitizeText(
        body.additionalInfo !== undefined ? body.additionalInfo : existing.additionalInfo,
        RESOURCE_ADDITIONAL_INFO_MAX_LEN,
        true
      );
      if (cleanAddInfo) {
        const parsedResExtra = parseResourceAdditionalInfo(cleanAddInfo);
        if (parsedResExtra.extras.sourceUrl) {
          const srcCheck = validateSafeUrl(parsedResExtra.extras.sourceUrl, 'Original source URL', false);
          if (!srcCheck.ok) return { ok: false, error: srcCheck.error || 'Invalid original source URL.' };
        }
      }
      updates.additionalInfo = cleanAddInfo;
    }

    if (body.accessUrl !== undefined || strict) {
      const accCheck = validateSafeUrl(
        body.accessUrl !== undefined ? body.accessUrl : existing.accessUrl,
        'Access URL',
        strict
      );
      if (!accCheck.ok) return { ok: false, error: accCheck.error || 'Invalid access URL.' };
      if (accCheck.value !== undefined) {
        updates.accessUrl = accCheck.value;
        updates.primaryUrl = accCheck.value;
      } else if (body.accessUrl !== undefined) {
        updates.accessUrl = '';
      }
    }
  } else {
    // Skill
    const outcomes = sanitizeText(body.learningOutcomes !== undefined ? body.learningOutcomes : existing.learningOutcomes, 3000, true);
    if (strict && outcomes.length < 10) {
      return { ok: false, error: 'Please describe what users can learn or achieve with this skill.' };
    }
    if (body.learningOutcomes !== undefined || strict) updates.learningOutcomes = outcomes;

    const rawLevel = sanitizeText(body.learningLevel !== undefined ? body.learningLevel : existing.learningLevel, 32).toLowerCase();
    if (strict && !CONTENT_SKILL_LEVELS.includes(rawLevel as ContentSkillLevel)) {
      return { ok: false, error: 'Please select a recommended learning level (Beginner, Intermediate, or Advanced).' };
    }
    if (rawLevel && CONTENT_SKILL_LEVELS.includes(rawLevel as ContentSkillLevel)) {
      updates.learningLevel = rawLevel as ContentSkillLevel;
    } else if (body.learningLevel !== undefined && rawLevel) {
      return { ok: false, error: 'Please select a valid learning level.' };
    }

    if (body.relatedLearningResources !== undefined || strict) {
      updates.relatedLearningResources = sanitizeText(
        body.relatedLearningResources !== undefined ? body.relatedLearningResources : existing.relatedLearningResources,
        3000,
        true
      );
    }
    if (body.additionalInfo !== undefined || strict) {
      updates.additionalInfo = sanitizeText(body.additionalInfo !== undefined ? body.additionalInfo : existing.additionalInfo, 3000, true);
    }
  }

  return { ok: true, updates };
}

function extractPublishableCoverFields(submission: ContentSubmissionRecord): Record<string, string> {
  const urlCheck = isSafeCoverImageUrl(submission.imageUrl);
  if (!urlCheck.ok || !urlCheck.value) {
    return {};
  }
  const fields: Record<string, string> = {
    imageUrl: urlCheck.value,
    imageAlt: submission.title
  };
  if (submission.imageStorageKey) {
    fields.imagePath = submission.imageStorageKey;
    fields.imageStorageKey = submission.imageStorageKey;
  }
  if (submission.imageFileName) {
    fields.imageFileName = submission.imageFileName;
  }
  if (submission.imageUploadedAt) {
    fields.imageUploadedAt = submission.imageUploadedAt;
  }
  return fields;
}

export function buildCanonicalPublishedEntity(submission: ContentSubmissionRecord, reviewerEmail: string): {
  collection: 'opportunities' | 'resources' | 'skills';
  entityId: string;
  data: Record<string, any>;
} {
  const now = new Date().toISOString();
  const baseSlug = slugify(submission.title);
  const shortSuffix = submission.id.slice(-6).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  const coverFields = extractPublishableCoverFields(submission);

  if (submission.contentType === 'opportunity') {
    const entityId = `opp-sub-${shortSuffix}-${Date.now().toString(36)}`;
    const slug = `${baseSlug}-${shortSuffix}`;
    const canonicalFields = mapOpportunitySubmissionToCanonicalFields(submission);
    return {
      collection: 'opportunities',
      entityId,
      data: {
        id: entityId,
        slug,
        title: submission.title,
        category: submission.category,
        organizationName: submission.organizationName || 'Partner Organization',
        summary: submission.description.slice(0, 260),
        description: submission.description,
        overview: submission.description,
        detailedOverview: submission.description,
        deadline: submission.deadline || '',
        ...canonicalFields,
        ...coverFields,
        isUserSubmitted: true,
        submissionId: submission.id,
        status: 'published',
        verificationStatus: 'verified',
        lastVerifiedAt: now,
        verifiedByEmail: reviewerEmail,
        publishedByEmail: reviewerEmail,
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
        views: 0,
        saves: 0
      }
    };
  }

  if (submission.contentType === 'resource') {
    const entityId = `res-sub-${shortSuffix}-${Date.now().toString(36)}`;
    const slug = `${baseSlug}-${shortSuffix}`;
    const canonicalFields = mapResourceSubmissionToCanonicalFields(submission);
    return {
      collection: 'resources',
      entityId,
      data: {
        id: entityId,
        slug,
        title: submission.title,
        category: submission.category,
        description: submission.description,
        ...canonicalFields,
        ...coverFields,
        isUserSubmitted: true,
        submissionId: submission.id,
        status: 'published',
        verificationStatus: 'verified',
        lastVerifiedAt: now,
        verifiedByEmail: reviewerEmail,
        publishedByEmail: reviewerEmail,
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
        views: 0,
        saves: 0
      }
    };
  }

  // Skill
  const entityId = `skl-sub-${shortSuffix}-${Date.now().toString(36)}`;
  const slug = `${baseSlug}-${shortSuffix}`;
  return {
    collection: 'skills',
    entityId,
    data: {
      id: entityId,
      name: submission.title,
      slug,
      category: submission.category,
      description: submission.description,
      detailedDescription: submission.additionalInfo
        ? `${submission.description}\n\n${submission.additionalInfo}`
        : submission.description,
      level: mapSubmissionLevelToSkillLevel(submission.learningLevel),
      demandLevel: 'High',
      whatItIsUsedFor: splitLines(submission.learningOutcomes),
      learningResources: parseRelatedSkillResources(submission.relatedLearningResources),
      relatedSkills: [],
      topCareers: [],
      toolsAndSoftware: [],
      certifications: [],
      practicalProjects: [],
      ...coverFields,
      source: 'Community Submission (Verified)',
      verificationStatus: 'verified',
      lastVerifiedAt: now,
      status: 'published',
      isCustom: true,
      isUserSubmitted: true,
      submissionId: submission.id,
      publishedAt: now,
      views: 0,
      saves: 0,
      createdAt: now,
      updatedAt: now
    }
  };
}

export function createContentSubmissionsRouter() {
  const router = express.Router();

  // AUTHENTICATED USERS ONLY: Submit an Opportunity, Educational Resource, or Skill (always saved as 'pending' after manual acknowledgement)
  router.post('/content-submissions', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const verifiedUser = req.user;
      const bearerToken = parseBearerToken(req);
      if (!verifiedUser?.uid || !bearerToken) {
        return res.status(401).json({
          success: false,
          code: 'auth_required',
          error:
            'Your Opportunity Ghana account is required to submit content. Sign in or register for free to share opportunities, resources and skills with our community.'
        });
      }

      const clientKey = `${verifiedUser.uid}:${getClientKey(req)}`;
      if (!checkRateLimit(clientKey)) {
        return res.status(429).json({
          success: false,
          error: 'You have submitted several items recently. Please wait a few minutes before submitting again.'
        });
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};

      // Honeypot check against spam bots
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        return res.status(201).json({
          success: true,
          id: `sub_opp_${Date.now()}`,
          status: 'pending',
          message: 'Your submission has been received and is pending review by the Opportunity Ghana team.'
        });
      }

      // 1. Require manual acknowledgement strictly on server side
      const manualAcknowledged = body.manualAcknowledged === true;
      const manualVersion = sanitizeText(body.manualVersion, 32);
      const acknowledgedAt = sanitizeText(body.acknowledgedAt, 64);
      if (!manualAcknowledged || manualVersion !== SUBMISSION_MANUAL_VERSION || !isValidIsoTimestamp(acknowledgedAt)) {
        return res.status(400).json({
          success: false,
          error: 'You must read and acknowledge the Opportunity Ghana Content Submission Manual before submitting.'
        });
      }

      // 2. Validate content type
      const rawType = sanitizeText(body.contentType, 32).toLowerCase();
      if (!CONTENT_SUBMISSION_TYPES.includes(rawType as ContentSubmissionType)) {
        return res.status(400).json({
          success: false,
          error: 'Please select a valid content type: Opportunity, Resource, or Skill.'
        });
      }
      const contentType = rawType as ContentSubmissionType;

      // 3. Validate shared title, category, description
      const titleLabel = contentType === 'skill' ? 'Skill name' : 'Title';
      const title = sanitizeText(body.title, 200);
      if (title.length < 3) {
        return res.status(400).json({
          success: false,
          error: `${titleLabel} is required (at least 3 characters).`
        });
      }

      const category = sanitizeText(body.category, 120);
      if (!isValidCategoryForType(contentType, category)) {
        return res.status(400).json({
          success: false,
          error: `Please select a valid category for your ${contentType} submission.`
        });
      }

      const description = sanitizeText(body.description, 5000, true);
      if (description.length < 20) {
        return res.status(400).json({
          success: false,
          error: 'Please provide a clear description (at least 20 characters).'
        });
      }

      // Optional contributor email
      const rawContributorEmail = sanitizeText(body.contributorEmail, 254).toLowerCase();
      if (rawContributorEmail && !EMAIL_REGEX.test(rawContributorEmail)) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid contact email address or leave it blank.'
        });
      }
      const contributorName = sanitizeText(body.contributorName, 160);

      // Authoritative ownership: derive contributorId strictly from the verified Firebase token UID.
      // Never trust any userId/contributorId supplied by the client body.
      const verifiedUserId = verifiedUser.uid;
      const verifiedUserEmail = verifiedUser.email ? verifiedUser.email.trim().toLowerCase() : undefined;
      const usableToken = bearerToken;

      const now = new Date().toISOString();
      const expectedPrefix = `${getIdPrefix(contentType)}_`;
      const requestedId = sanitizeText(body.submissionId, 100);
      let submissionId: string;
      if (requestedId) {
        if (!SAFE_ID_REGEX.test(requestedId) || !requestedId.startsWith(expectedPrefix)) {
          return res.status(400).json({
            success: false,
            error: 'Invalid submission ID format.'
          });
        }
        const collision = await getContentSubmissionByIdFromFirestore(requestedId, usableToken);
        if (collision.ok && collision.item) {
          return res.status(409).json({
            success: false,
            error: 'This submission ID already exists. Please refresh the form and try again.'
          });
        }
        submissionId = requestedId;
      } else {
        submissionId = `${expectedPrefix}${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      }

      // Build strictly validated record (ignoring any client-supplied status/ownership/review/publish fields)
      const record: ContentSubmissionRecord = {
        id: submissionId,
        contentType,
        title,
        category,
        description,
        manualAcknowledged: true,
        manualVersion: SUBMISSION_MANUAL_VERSION,
        acknowledgedAt,
        contributorId: verifiedUserId,
        contributorEmail: verifiedUserEmail || rawContributorEmail || undefined,
        contributorName: contributorName || undefined,
        status: 'pending',
        adminNotes: '',
        submissionHistory: [
          {
            event: 'submitted',
            timestamp: now,
            actor: contributorName || verifiedUserEmail || 'Contributor'
          }
        ],
        submittedAt: now,
        createdAt: now,
        updatedAt: now
      };

      // 4. Content-type-specific field validation
      if (contentType === 'opportunity') {
        const organizationName = sanitizeText(body.organizationName, 200);
        if (organizationName.length < 2) {
          return res.status(400).json({
            success: false,
            error: 'Please provide the organisation or provider offering this opportunity.'
          });
        }
        const eligibilityRequirements = sanitizeText(body.eligibilityRequirements, 3000, true);
        if (eligibilityRequirements.length < 10) {
          return res.status(400).json({
            success: false,
            error: 'Please provide eligibility requirements (at least 10 characters).'
          });
        }
        const location = sanitizeText(body.location, 200);
        if (location.length < 2) {
          return res.status(400).json({
            success: false,
            error: 'Please specify the location or availability for this opportunity.'
          });
        }
        const appUrlCheck = validateSafeUrl(body.applicationUrl, 'Official application URL', true);
        if (!appUrlCheck.ok) {
          return res.status(400).json({ success: false, error: appUrlCheck.error });
        }
        const sourceUrlCheck = validateSafeUrl(body.sourceUrl, 'Source or verification URL', true);
        if (!sourceUrlCheck.ok) {
          return res.status(400).json({ success: false, error: sourceUrlCheck.error });
        }

        const cleanAddInfo = sanitizeText(body.additionalInfo, OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN, true);
        if (cleanAddInfo) {
          const parsedExtra = parseOpportunityAdditionalInfo(cleanAddInfo);
          if (parsedExtra.extras.employerWebsite) {
            const empCheck = validateSafeUrl(parsedExtra.extras.employerWebsite, 'Employer website URL', false);
            if (!empCheck.ok) {
              return res.status(400).json({ success: false, error: empCheck.error });
            }
          }
        }

        record.organizationName = organizationName;
        record.eligibilityRequirements = eligibilityRequirements;
        record.location = location;
        record.deadline = sanitizeText(body.deadline, 120) || undefined;
        record.fundingType = sanitizeText(body.fundingType, 120) || undefined;
        record.fundingAmount = sanitizeText(body.fundingAmount, 160) || undefined;
        record.applicationUrl = appUrlCheck.value;
        record.primaryUrl = appUrlCheck.value;
        record.sourceUrl = sourceUrlCheck.value;
        record.contactInfo = sanitizeText(body.contactInfo, 300) || undefined;
        record.additionalInfo = cleanAddInfo || undefined;
      } else if (contentType === 'resource') {
        const accessUrlCheck = validateSafeUrl(body.accessUrl, 'Access URL', true);
        if (!accessUrlCheck.ok) {
          return res.status(400).json({ success: false, error: accessUrlCheck.error });
        }
        const originalSource = sanitizeText(body.originalSource, 300);
        if (originalSource.length < 2) {
          return res.status(400).json({
            success: false,
            error: 'Please provide the original source or attribution for this resource.'
          });
        }

        const cleanResAddInfo = sanitizeText(body.additionalInfo, RESOURCE_ADDITIONAL_INFO_MAX_LEN, true);
        if (cleanResAddInfo) {
          const parsedResExtra = parseResourceAdditionalInfo(cleanResAddInfo);
          if (parsedResExtra.extras.sourceUrl) {
            const srcCheck = validateSafeUrl(parsedResExtra.extras.sourceUrl, 'Original source URL', false);
            if (!srcCheck.ok) {
              return res.status(400).json({ success: false, error: srcCheck.error });
            }
          }
        }

        record.accessUrl = accessUrlCheck.value;
        record.primaryUrl = accessUrlCheck.value;
        record.originalSource = originalSource;
        record.intendedAudience = sanitizeText(body.intendedAudience, 500) || undefined;
        record.subjectOrTopic = sanitizeText(body.subjectOrTopic, 200) || undefined;
        record.additionalInfo = cleanResAddInfo || undefined;
      } else {
        // Skill
        const learningOutcomes = sanitizeText(body.learningOutcomes, 3000, true);
        if (learningOutcomes.length < 10) {
          return res.status(400).json({
            success: false,
            error: 'Please describe what users can learn or achieve with this skill.'
          });
        }
        const rawLevel = sanitizeText(body.learningLevel, 32).toLowerCase();
        if (!CONTENT_SKILL_LEVELS.includes(rawLevel as ContentSkillLevel)) {
          return res.status(400).json({
            success: false,
            error: 'Please select a recommended learning level (Beginner, Intermediate, or Advanced).'
          });
        }

        record.learningOutcomes = learningOutcomes;
        record.learningLevel = rawLevel as ContentSkillLevel;
        record.relatedLearningResources = sanitizeText(body.relatedLearningResources, 3000, true) || undefined;
        record.additionalInfo = sanitizeText(body.additionalInfo, 3000, true) || undefined;
      }

      // 4b. Optional cover image validation (never mandatory; strictly enforces HTTPS and owner/submission Storage path)
      const coverValidation = validateCoverImageUpdates(contentType, verifiedUserId, submissionId, body, undefined, true);
      if (!coverValidation.ok) {
        return res.status(400).json({ success: false, error: coverValidation.error });
      }
      if (coverValidation.fields.imageUrl) {
        record.imageUrl = coverValidation.fields.imageUrl;
      }
      if (coverValidation.fields.imageStorageKey) {
        record.imageStorageKey = coverValidation.fields.imageStorageKey;
      }
      if (coverValidation.fields.pendingImageKey) {
        record.pendingImageKey = coverValidation.fields.pendingImageKey;
      }
      if (coverValidation.fields.imageFileName) {
        record.imageFileName = coverValidation.fields.imageFileName;
      }
      if (coverValidation.fields.imageUploadedAt) {
        record.imageUploadedAt = coverValidation.fields.imageUploadedAt;
      }

      // 5. Duplicate submission check (recent in-memory + Firestore when Admin SDK credentialed)
      if (isRecentlySubmitted(contentType, record.title, record.primaryUrl)) {
        return res.status(409).json({
          success: false,
          error: 'A similar submission was recently received. Please avoid submitting duplicates while it is under review.'
        });
      }

      const dupCheck = await checkDuplicateSubmissionInFirestore(contentType, record.title, record.primaryUrl);
      if (dupCheck.isDuplicate) {
        return res.status(409).json({
          success: false,
          error: 'This item appears to have already been submitted and is pending or approved in our queue.'
        });
      }

      // 6. Persist to Firestore (never fake success)
      const saveResult = await createContentSubmissionInFirestore(record, usableToken);
      if (!saveResult.ok) {
        if (saveResult.errorCode === 'permission_denied') {
          if (saveResult.httpStatus === 401) {
            return res.status(401).json({
              success: false,
              code: 'auth_required',
              error: 'Your sign-in session is missing or expired. Please sign in again and retry.'
            });
          }
          return res.status(503).json({
            success: false,
            code: 'firestore_permission_denied',
            error:
              'Your submission could not be saved because database security validation rejected the request. Please review your details and try again. If you attached a cover image, try removing it or contact the Opportunity Ghana team if the issue continues.'
          });
        }
        if (saveResult.errorCode === 'config_missing') {
          return res.status(503).json({
            success: false,
            code: 'database_not_configured',
            error: 'Submissions are temporarily unavailable because the database connection is not configured.'
          });
        }
        if (saveResult.errorCode === 'network_error') {
          return res.status(503).json({
            success: false,
            code: 'database_unreachable',
            error: 'We could not reach the database to save your submission. Please try again in a moment.'
          });
        }
        return res.status(503).json({
          success: false,
          code: 'database_write_failed',
          error: 'We could not save your submission right now. Please try again in a moment.'
        });
      }

      rememberFingerprint(contentType, record.title, record.primaryUrl);

      // Trigger "Submission Received" notification for authenticated contributors (graceful — never blocks save)
      const notifResult = await createSubmissionNotification({
        notificationType: 'received',
        contributorId: record.contributorId,
        submissionId: record.id,
        submissionTitle: record.title,
        submissionType: record.contentType,
        submissionCategory: record.category,
        authToken: usableToken
      });

      return res.status(201).json({
        success: true,
        id: record.id,
        contentType: record.contentType,
        status: 'pending',
        submittedAt: record.submittedAt,
        notificationStatus: notifResult.status,
        message: 'Thank you! Your submission has been received and is pending review by our editorial team before publication.'
      });
    } catch (err: any) {
      console.error('[ContentSubmissionsRouter] POST /api/content-submissions error:', err);
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          error: 'An unexpected error occurred while saving your submission. Please try again.'
        });
      }
    }
  });

  // AUTHENTICATED CONTRIBUTOR: List ONLY the signed-in user's own submissions
  router.get('/my-submissions', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.uid;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }
    const token = parseBearerToken(req);
    const result = await listUserContentSubmissionsFromFirestore(userId, token);
    if (!result.ok) {
      return res.status(503).json({
        success: false,
        error: result.error || 'Could not load your submissions right now.'
      });
    }
    return res.json({ success: true, items: result.items });
  });

  // AUTHENTICATED CONTRIBUTOR: Fetch a single submission strictly verifying ownership
  router.get('/my-submissions/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.uid;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid submission ID.' });
    }
    const token = parseBearerToken(req);
    const result = await getContentSubmissionForUserFromFirestore(id, userId, token);
    if (result.forbidden) {
      return res.status(403).json({ success: false, error: result.error || 'You do not have permission to view this submission.' });
    }
    if (result.notFound) {
      return res.status(404).json({ success: false, error: 'Submission not found.' });
    }
    if (!result.ok || !result.item) {
      return res.status(503).json({ success: false, error: result.error || 'Could not load submission.' });
    }
    return res.json({ success: true, item: result.item });
  });

  // AUTHENTICATED CONTRIBUTOR: Save Changes (draft progress) while status is 'changes_requested'
  router.patch('/my-submissions/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.uid;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid submission ID.' });
    }

    const token = parseBearerToken(req);
    const existingRes = await getContentSubmissionForUserFromFirestore(id, userId, token);
    if (existingRes.forbidden) {
      return res.status(403).json({ success: false, error: 'You do not have permission to edit this submission.' });
    }
    if (existingRes.notFound) {
      return res.status(404).json({ success: false, error: 'Submission not found.' });
    }
    if (!existingRes.ok || !existingRes.item) {
      return res.status(503).json({ success: false, error: existingRes.error || 'Could not load submission.' });
    }

    const existing = existingRes.item;
    if (existing.publishedEntityId || existing.status !== 'changes_requested') {
      return res.status(409).json({
        success: false,
        error: 'This submission can only be edited when corrections have been requested by an administrator.'
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const validated = buildValidatedContributorUpdates(existing.contentType, userId, body, existing, false);
    if (!validated.ok) {
      return res.status(400).json({ success: false, error: validated.error });
    }

    const now = new Date().toISOString();
    const diffs = computeSubmissionFieldChanges(existing, { ...existing, ...validated.updates }, existing.contentType);
    const updates: Record<string, any> = {
      ...validated.updates,
      status: 'changes_requested',
      lastModifiedAt: now,
      updatedAt: now
    };

    if (!existing.originalData) {
      updates.originalData = extractSubmissionSnapshot(existing);
    }

    if (diffs.length > 0) {
      updates.submissionHistory = appendHistoryEntry(existing.submissionHistory, {
        event: 'draft_saved',
        timestamp: now,
        actor: req.user?.email || existing.contributorName || 'Contributor',
        changedFields: diffs.map((d) => d.field)
      });
    }

    const saveRes = await updateContentSubmissionInFirestore(id, updates, token);
    if (!saveRes.ok) {
      const isPermDenied = saveRes.errorCode === 'permission_denied';
      console.warn('[ContentSubmissionsRouter] Contributor draft save failed:', {
        submissionId: id,
        contentType: existing.contentType,
        status: existing.status,
        updateKeys: Object.keys(updates),
        hasPendingImageKey: Boolean(updates.pendingImageKey),
        httpStatus: saveRes.httpStatus,
        errorCode: saveRes.errorCode,
        error: saveRes.error
      });
      return res.status(isPermDenied ? 403 : 503).json({
        success: false,
        code: isPermDenied ? 'firestore_permission_denied' : 'database_write_failed',
        error: saveRes.error || 'Could not save your changes right now.'
      });
    }

    const refreshed = await getContentSubmissionForUserFromFirestore(id, userId, token);
    return res.json({
      success: true,
      item: refreshed.item || { ...existing, ...updates },
      message: 'Your changes have been saved. Click "Resubmit for Review" when you are ready for our team to review your updates.'
    });
  });

  // AUTHENTICATED CONTRIBUTOR: Resubmit corrected submission for review
  router.post('/my-submissions/:id/resubmit', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userId = req.user?.uid;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Authentication required.' });
    }
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid submission ID.' });
    }

    const token = parseBearerToken(req);
    const existingRes = await getContentSubmissionForUserFromFirestore(id, userId, token);
    if (existingRes.forbidden) {
      return res.status(403).json({ success: false, error: 'You do not have permission to resubmit this submission.' });
    }
    if (existingRes.notFound) {
      return res.status(404).json({ success: false, error: 'Submission not found.' });
    }
    if (!existingRes.ok || !existingRes.item) {
      return res.status(503).json({ success: false, error: existingRes.error || 'Could not load submission.' });
    }

    const existing = existingRes.item;
    if (existing.publishedEntityId || existing.status !== 'changes_requested') {
      return res.status(409).json({
        success: false,
        error: 'Only submissions marked as Correction Requested can be resubmitted for review.'
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const validated = buildValidatedContributorUpdates(existing.contentType, userId, body, existing, true);
    if (!validated.ok) {
      return res.status(400).json({ success: false, error: validated.error });
    }

    const now = new Date().toISOString();
    const nextCount = (existing.resubmissionCount || 0) + 1;
    const baselineForDiff = existing.originalData || extractSubmissionSnapshot(existing);
    const previousSnapshot = extractSubmissionSnapshot(existing);
    const diffs = computeSubmissionFieldChanges(baselineForDiff, { ...existing, ...validated.updates }, existing.contentType);

    const updates: Record<string, any> = {
      ...validated.updates,
      status: 'resubmitted',
      resubmittedAt: now,
      resubmissionCount: nextCount,
      lastModifiedAt: now,
      updatedAt: now,
      previousSubmissionData: previousSnapshot,
      submissionHistory: appendHistoryEntry(existing.submissionHistory, {
        event: 'resubmitted',
        timestamp: now,
        actor: req.user?.email || existing.contributorName || 'Contributor',
        note: `Resubmission #${nextCount}`,
        changedFields: diffs.map((d) => d.field)
      })
    };

    if (!existing.originalData) {
      updates.originalData = previousSnapshot;
    }

    const saveRes = await updateContentSubmissionInFirestore(id, updates, token);
    if (!saveRes.ok) {
      const isPermDenied = saveRes.errorCode === 'permission_denied';
      console.warn('[ContentSubmissionsRouter] Contributor resubmit failed:', {
        submissionId: id,
        contentType: existing.contentType,
        status: existing.status,
        nextResubmissionCount: nextCount,
        updateKeys: Object.keys(updates),
        hasPendingImageKey: Boolean(updates.pendingImageKey),
        hasOriginalDataUpdate: updates.originalData !== undefined,
        httpStatus: saveRes.httpStatus,
        errorCode: saveRes.errorCode,
        error: saveRes.error
      });
      return res.status(isPermDenied ? 403 : 503).json({
        success: false,
        code: isPermDenied ? 'firestore_permission_denied' : 'database_write_failed',
        error: saveRes.error || 'Could not resubmit your submission right now.'
      });
    }

    // Trigger "Submission Resubmitted" notification for the original contributor (graceful)
    const notificationResult = await createSubmissionNotification({
      notificationType: 'resubmitted',
      contributorId: existing.contributorId,
      submissionId: existing.id,
      submissionTitle: updates.title || existing.title,
      submissionType: existing.contentType,
      submissionCategory: updates.category || existing.category,
      cycleCount: nextCount,
      authToken: token
    });

    const refreshed = await getContentSubmissionForUserFromFirestore(id, userId, token);
    return res.json({
      success: true,
      item: refreshed.item || { ...existing, ...updates },
      notification: {
        event: notificationResult.event,
        status: notificationResult.status,
        notificationId: notificationResult.notificationId,
        reason: notificationResult.reason,
        error: notificationResult.error
      },
      message:
        'Your corrected submission has been successfully resubmitted. Our team will review the updated information and notify you of any further updates.'
    });
  });

  // ADMIN ONLY: List content submissions with optional type, status, search filters + metrics
  router.get('/admin/content-submissions', requireAdminOrEditor, async (req: AuthenticatedRequest, res) => {
    const token = parseBearerToken(req);
    const result = await listContentSubmissionsFromFirestore(token);
    if (!result.ok) {
      return res.status(503).json({
        success: false,
        error: result.error || 'Could not load content submissions from Firestore.'
      });
    }

    const metrics = computeContentSubmissionMetrics(result.items);
    let filtered = result.items;

    const typeFilter = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';
    if (typeFilter && typeFilter !== 'all' && CONTENT_SUBMISSION_TYPES.includes(typeFilter as ContentSubmissionType)) {
      filtered = filtered.filter((item) => item.contentType === typeFilter);
    }

    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : '';
    if (statusFilter && statusFilter !== 'all' && CONTENT_SUBMISSION_STATUSES.includes(statusFilter as ContentSubmissionStatus)) {
      filtered = filtered.filter((item) => item.status === statusFilter);
    }

    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    if (search) {
      filtered = filtered.filter((item) =>
        item.title.toLowerCase().includes(search) ||
        item.category.toLowerCase().includes(search) ||
        (item.organizationName || '').toLowerCase().includes(search) ||
        (item.originalSource || '').toLowerCase().includes(search) ||
        (item.contributorEmail || '').toLowerCase().includes(search) ||
        item.id.toLowerCase().includes(search)
      );
    }

    return res.json({
      success: true,
      items: filtered,
      metrics
    });
  });

  // ADMIN ONLY: Get single content submission
  router.get('/admin/content-submissions/:id', requireAdminOrEditor, async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid submission ID.' });
    }
    const token = parseBearerToken(req);
    const result = await getContentSubmissionByIdFromFirestore(id, token);
    if (!result.ok) {
      return res.status(503).json({ success: false, error: result.error || 'Failed to load submission.' });
    }
    if (!result.item) {
      return res.status(404).json({ success: false, error: 'Submission not found.' });
    }
    return res.json({ success: true, item: result.item });
  });

  // ADMIN ONLY: Edit fields and/or update review status (approve, reject with reason, request corrections)
  router.patch('/admin/content-submissions/:id', requireAdminOrEditor, async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid submission ID.' });
    }

    const token = parseBearerToken(req);
    const existingRes = await getContentSubmissionByIdFromFirestore(id, token);
    if (!existingRes.ok) {
      return res.status(503).json({ success: false, error: existingRes.error || 'Failed to load submission.' });
    }
    if (!existingRes.item) {
      return res.status(404).json({ success: false, error: 'Submission not found.' });
    }
    const existing = existingRes.item;

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const now = new Date().toISOString();
    const updates: Record<string, any> = {
      reviewedBy: req.user?.email || 'Administrator',
      reviewedAt: now,
      updatedAt: now
    };

    if (body.status !== undefined) {
      const nextStatus = sanitizeText(body.status, 32).toLowerCase();
      if (!CONTENT_SUBMISSION_STATUSES.includes(nextStatus as ContentSubmissionStatus)) {
        return res.status(400).json({ success: false, error: 'Invalid submission status.' });
      }
      if (nextStatus === 'rejected') {
        const reason = sanitizeText(body.rejectionReason, 2000, true);
        if (reason.length < 5) {
          return res.status(400).json({
            success: false,
            error: 'Please provide a rejection reason (at least 5 characters).'
          });
        }
        updates.rejectionReason = reason;
      } else if (nextStatus === 'changes_requested') {
        const note = sanitizeText(body.correctionInstructions ?? body.adminNotes ?? body.rejectionReason, 3000, true);
        if (note.length < 5) {
          return res.status(400).json({
            success: false,
            error: 'Please describe the corrections requested in the instructions field.'
          });
        }
        updates.adminNotes = note;
        updates.correctionInstructions = note;
        updates.correctionRequestedAt = now;
        updates.correctionRequestedBy = req.user?.email || 'Administrator';
        const prevCorrInstructions = (existing.correctionInstructions || existing.adminNotes || '').trim();
        const isNewCorrectionCycle = existing.status !== 'changes_requested' || note !== prevCorrInstructions;
        updates.correctionRequestCount = isNewCorrectionCycle
          ? (existing.correctionRequestCount || 0) + 1
          : (existing.correctionRequestCount || 1);

        if (Array.isArray(body.correctionFields)) {
          const allowed = getAllowedCorrectionFieldKeys(existing.contentType);
          updates.correctionFields = body.correctionFields
            .filter((f: unknown): f is string => typeof f === 'string' && allowed.has(f))
            .slice(0, 20);
        }

        if (!existing.originalData) {
          updates.originalData = extractSubmissionSnapshot(existing);
        }
      }
      updates.status = nextStatus;

      if (nextStatus !== existing.status || nextStatus === 'changes_requested') {
        const histNote =
          nextStatus === 'rejected'
            ? updates.rejectionReason
            : nextStatus === 'changes_requested'
            ? updates.correctionInstructions
            : undefined;
        updates.submissionHistory = appendHistoryEntry(existing.submissionHistory, {
          event: nextStatus === 'changes_requested' ? 'correction_requested' : nextStatus,
          timestamp: now,
          actor: req.user?.email || 'Administrator',
          note: histNote
        });
      }
    }

    if (body.adminNotes !== undefined && updates.adminNotes === undefined) {
      updates.adminNotes = sanitizeText(body.adminNotes, 3000, true);
    }
    if (body.rejectionReason !== undefined && updates.rejectionReason === undefined) {
      updates.rejectionReason = sanitizeText(body.rejectionReason, 2000, true);
    }

    // Editable content fields (for editorial corrections before approval)
    if (body.title !== undefined) {
      const v = sanitizeText(body.title, 200);
      if (v.length < 3) return res.status(400).json({ success: false, error: 'Title must be at least 3 characters.' });
      updates.title = v;
    }
    if (body.category !== undefined) {
      const v = sanitizeText(body.category, 120);
      if (!isValidCategoryForType(existing.contentType, v)) {
        return res.status(400).json({ success: false, error: 'Invalid category for this content type.' });
      }
      updates.category = v;
    }
    if (body.description !== undefined) {
      const v = sanitizeText(body.description, 5000, true);
      if (v.length < 15) return res.status(400).json({ success: false, error: 'Description must be at least 15 characters.' });
      updates.description = v;
    }

    const optionalTextFields: Array<[string, number, boolean]> = [
      ['organizationName', 200, false],
      ['eligibilityRequirements', 3000, true],
      ['location', 200, false],
      ['deadline', 120, false],
      ['fundingType', 120, false],
      ['fundingAmount', 160, false],
      ['contactInfo', 300, false],
      ['intendedAudience', 500, false],
      ['subjectOrTopic', 200, false],
      ['originalSource', 300, false],
      ['learningOutcomes', 3000, true],
      ['relatedLearningResources', 3000, true],
      ['additionalInfo', 3000, true]
    ];
    for (const [field, maxLen, allowNewlines] of optionalTextFields) {
      if (body[field] !== undefined) {
        updates[field] = sanitizeText(body[field], maxLen, allowNewlines);
      }
    }
    if (existing.contentType === 'opportunity' && updates.additionalInfo) {
      const parsedExtra = parseOpportunityAdditionalInfo(updates.additionalInfo);
      if (parsedExtra.extras.employerWebsite) {
        const empCheck = validateSafeUrl(parsedExtra.extras.employerWebsite, 'Employer website URL', false);
        if (!empCheck.ok) return res.status(400).json({ success: false, error: empCheck.error });
      }
    }
    if (existing.contentType === 'resource' && updates.additionalInfo) {
      const parsedResExtra = parseResourceAdditionalInfo(updates.additionalInfo);
      if (parsedResExtra.extras.sourceUrl) {
        const srcCheck = validateSafeUrl(parsedResExtra.extras.sourceUrl, 'Original source URL', false);
        if (!srcCheck.ok) return res.status(400).json({ success: false, error: srcCheck.error });
      }
    }

    if (body.learningLevel !== undefined) {
      const lvl = sanitizeText(body.learningLevel, 32).toLowerCase();
      if (lvl && !CONTENT_SKILL_LEVELS.includes(lvl as ContentSkillLevel)) {
        return res.status(400).json({ success: false, error: 'Invalid learning level.' });
      }
      if (lvl) updates.learningLevel = lvl;
    }

    if (body.applicationUrl !== undefined) {
      const check = validateSafeUrl(body.applicationUrl, 'Official application URL', existing.contentType === 'opportunity');
      if (!check.ok) return res.status(400).json({ success: false, error: check.error });
      if (check.value) {
        updates.applicationUrl = check.value;
        updates.primaryUrl = check.value;
      }
    }
    if (body.sourceUrl !== undefined) {
      const check = validateSafeUrl(body.sourceUrl, 'Source or verification URL', existing.contentType === 'opportunity');
      if (!check.ok) return res.status(400).json({ success: false, error: check.error });
      if (check.value) updates.sourceUrl = check.value;
    }
    if (body.accessUrl !== undefined) {
      const check = validateSafeUrl(body.accessUrl, 'Access URL', existing.contentType === 'resource');
      if (!check.ok) return res.status(400).json({ success: false, error: check.error });
      if (check.value) {
        updates.accessUrl = check.value;
        updates.primaryUrl = check.value;
      }
    }
    if (body.removeImage === true) {
      updates.imageUrl = '';
      updates.imageStorageKey = '';
      updates.pendingImageKey = '';
      updates.imageFileName = '';
      updates.imageUploadedAt = '';
    } else {
      if (body.imageUrl !== undefined) {
        const imgCheck = isSafeCoverImageUrl(body.imageUrl);
        if (!imgCheck.ok) return res.status(400).json({ success: false, error: imgCheck.error });
        updates.imageUrl = imgCheck.value || '';
      }
      if (body.imageStorageKey !== undefined) {
        const sk = sanitizeText(body.imageStorageKey, 500);
        if (sk && (sk.includes('..') || sk.includes('\\') || sk.includes('//'))) {
          return res.status(400).json({ success: false, error: 'Invalid image storage key.' });
        }
        updates.imageStorageKey = sk;
      }
      if (body.pendingImageKey !== undefined) {
        const pk = sanitizeText(body.pendingImageKey, 500);
        if (pk && (pk.includes('..') || pk.includes('\\') || pk.includes('//') || !pk.startsWith('pending/'))) {
          return res.status(400).json({ success: false, error: 'Invalid pending image key.' });
        }
        updates.pendingImageKey = pk;
      }
      if (body.imageFileName !== undefined) {
        updates.imageFileName = sanitizeImageFileName(body.imageFileName);
      }
      if (body.imageUploadedAt !== undefined) {
        const ts = sanitizeText(body.imageUploadedAt, 64);
        if (ts && !isValidIsoTimestamp(ts)) {
          return res.status(400).json({ success: false, error: 'Invalid cover image upload timestamp.' });
        }
        updates.imageUploadedAt = ts;
      }
    }

    const updateRes = await updateContentSubmissionInFirestore(id, updates, token);
    if (!updateRes.ok) {
      return res.status(503).json({ success: false, error: updateRes.error || 'Could not update submission.' });
    }

    // Trigger notification ONLY when status or relevant review information actually changed
    const nextStatus = (updates.status ?? existing.status) as ContentSubmissionStatus;
    const statusChanged = updates.status !== undefined && updates.status !== existing.status;
    const rejectionReasonChanged =
      updates.rejectionReason !== undefined &&
      (updates.rejectionReason || '').trim() !== (existing.rejectionReason || '').trim();
    const adminNotesChanged =
      (updates.correctionInstructions !== undefined &&
        (updates.correctionInstructions || '').trim() !== (existing.correctionInstructions || existing.adminNotes || '').trim()) ||
      (updates.adminNotes !== undefined &&
        (updates.adminNotes || '').trim() !== (existing.adminNotes || '').trim());

    let notificationEvent: SubmissionNotificationType | null = null;
    if (nextStatus === 'under_review' && statusChanged) {
      notificationEvent = 'under_review';
    } else if (nextStatus === 'approved' && statusChanged) {
      notificationEvent = 'approved';
    } else if (nextStatus === 'rejected' && (statusChanged || rejectionReasonChanged)) {
      notificationEvent = 'rejected';
    } else if (nextStatus === 'changes_requested' && (statusChanged || adminNotesChanged)) {
      notificationEvent = 'correction_requested';
    }

    let notificationResult = null;
    if (notificationEvent) {
      const mergedSlug = existing.publishedEntitySlug || existing.publishedEntityId;
      const publishedUrl = existing.publishedEntityId
        ? getPublishedActionUrl(existing.contentType, mergedSlug)
        : undefined;

      const cycleCount =
        notificationEvent === 'correction_requested'
          ? (updates.correctionRequestCount ?? existing.correctionRequestCount ?? 1)
          : (existing.resubmissionCount || 0);

      notificationResult = await createSubmissionNotification({
        notificationType: notificationEvent,
        contributorId: existing.contributorId,
        submissionId: existing.id,
        submissionTitle: updates.title || existing.title,
        submissionType: existing.contentType,
        submissionCategory: updates.category || existing.category,
        rejectionReason: updates.rejectionReason ?? existing.rejectionReason,
        adminNotes: updates.correctionInstructions ?? updates.adminNotes ?? existing.correctionInstructions ?? existing.adminNotes,
        publishedUrl,
        isAlreadyPublished: Boolean(existing.publishedEntityId),
        cycleCount,
        authToken: token
      });

      const metaUpdates: Record<string, any> = {
        lastNotificationEvent: notificationEvent,
        lastNotificationStatus: notificationResult.status,
        lastNotificationAt: notificationResult.timestamp,
        lastNotificationError:
          notificationResult.status === 'failed'
            ? (notificationResult.error || 'Notification delivery failed.').slice(0, 300)
            : notificationResult.status === 'skipped'
            ? (notificationResult.reason || 'Notification skipped.').slice(0, 300)
            : ''
      };
      await updateContentSubmissionInFirestore(id, metaUpdates, token).catch(() => {});
      Object.assign(updates, metaUpdates);
    }

    const refreshed = await getContentSubmissionByIdFromFirestore(id, token);
    return res.json({
      success: true,
      item: refreshed.item || { ...existing, ...updates },
      notification: notificationResult
        ? {
            event: notificationResult.event,
            status: notificationResult.status,
            notificationId: notificationResult.notificationId,
            reason: notificationResult.reason,
            error: notificationResult.error
          }
        : undefined,
      message: 'Submission updated successfully.'
    });
  });

  // ADMIN ONLY: Approve & Publish submission into the live opportunities, resources, or skills collection
  router.post('/admin/content-submissions/:id/publish', requireAdminOrEditor, async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid submission ID.' });
    }

    const token = parseBearerToken(req);
    const existingRes = await getContentSubmissionByIdFromFirestore(id, token);
    if (!existingRes.ok) {
      return res.status(503).json({ success: false, error: existingRes.error || 'Failed to load submission.' });
    }
    if (!existingRes.item) {
      return res.status(404).json({ success: false, error: 'Submission not found.' });
    }
    const submission = existingRes.item;

    if (submission.publishedEntityId) {
      return res.status(409).json({
        success: false,
        error: `This submission has already been published (ID: ${submission.publishedEntityId}).`
      });
    }

    const reviewerEmail = req.user?.email || 'Administrator';
    const canonical = buildCanonicalPublishedEntity(submission, reviewerEmail);

    const writeRes = await writePublishedEntityToFirestore(
      canonical.collection,
      canonical.entityId,
      canonical.data,
      token
    );
    if (!writeRes.ok) {
      return res.status(503).json({
        success: false,
        error: writeRes.error || `Could not publish to ${canonical.collection}.`
      });
    }

    const now = new Date().toISOString();
    const publishedSlug = String(canonical.data.slug || canonical.entityId);
    const publishedUrl = getPublishedActionUrl(submission.contentType, publishedSlug);

    // Notify contributor that their content is now published (never blocks publish action)
    const notificationResult = await createSubmissionNotification({
      notificationType: 'published',
      contributorId: submission.contributorId,
      submissionId: submission.id,
      submissionTitle: submission.title,
      submissionType: submission.contentType,
      submissionCategory: submission.category,
      publishedUrl,
      isAlreadyPublished: true,
      authToken: token
    });

    const publishMeta: Record<string, any> = {
      status: 'approved',
      publishedEntityId: canonical.entityId,
      publishedEntitySlug: publishedSlug,
      publishedAt: now,
      reviewedBy: reviewerEmail,
      reviewedAt: now,
      updatedAt: now,
      submissionHistory: appendHistoryEntry(submission.submissionHistory, {
        event: 'published',
        timestamp: now,
        actor: reviewerEmail,
        note: `Published to ${canonical.collection}`
      }),
      lastNotificationEvent: 'published',
      lastNotificationStatus: notificationResult.status,
      lastNotificationAt: notificationResult.timestamp,
      lastNotificationError:
        notificationResult.status === 'failed'
          ? (notificationResult.error || 'Notification delivery failed.').slice(0, 300)
          : notificationResult.status === 'skipped'
          ? (notificationResult.reason || 'Notification skipped.').slice(0, 300)
          : ''
    };

    const markRes = await updateContentSubmissionInFirestore(id, publishMeta, token);
    if (!markRes.ok) {
      console.warn('[ContentSubmissionsRouter] Published entity saved, failed to mark submission:', markRes.error);
    }

    const refreshed = await getContentSubmissionByIdFromFirestore(id, token);
    return res.status(201).json({
      success: true,
      collection: canonical.collection,
      publishedEntityId: canonical.entityId,
      publishedEntitySlug: publishedSlug,
      publishedUrl,
      publishedEntity: canonical.data,
      notification: {
        event: notificationResult.event,
        status: notificationResult.status,
        notificationId: notificationResult.notificationId,
        reason: notificationResult.reason,
        error: notificationResult.error
      },
      item: refreshed.item || {
        ...submission,
        ...publishMeta
      },
      message: `Approved and published to ${canonical.collection}.`
    });
  });

  // ADMIN ONLY: Delete submission
  router.delete('/admin/content-submissions/:id', requireAdminOrEditor, async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '');
    if (!SAFE_ID_REGEX.test(id)) {
      return res.status(400).json({ success: false, error: 'Invalid submission ID.' });
    }
    const token = parseBearerToken(req);
    const delRes = await deleteContentSubmissionFromFirestore(id, token);
    if (!delRes.ok) {
      return res.status(503).json({ success: false, error: delRes.error || 'Could not delete submission.' });
    }
    return res.json({ success: true, message: 'Submission deleted.' });
  });

  return router;
}
