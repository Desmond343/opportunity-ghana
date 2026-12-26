/**
 * Shared validation and path helpers for optional content cover images
 * (Opportunities, Educational Resources, and Skills).
 *
 * Uses zero runtime-specific imports so it runs identically in the browser,
 * Node.js Express server (including Vercel ESM), and automated tests.
 */

export const COVER_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const COVER_IMAGE_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp'
] as const;

export const COVER_IMAGE_ALLOWED_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'webp'
] as const;

export type CoverImageMimeType = (typeof COVER_IMAGE_ALLOWED_MIME_TYPES)[number];
export type CoverContentType = 'opportunity' | 'resource' | 'skill';
export type CoverFolderName = 'opportunities' | 'resources' | 'skills';

export const COVER_IMAGE_HELPER_COPY =
  'Upload a cover image to make your submission more attractive and easier for visitors to recognise. This field is optional.';

const FOLDER_BY_TYPE: Record<CoverContentType, CoverFolderName> = {
  opportunity: 'opportunities',
  resource: 'resources',
  skill: 'skills'
};

const SAFE_COVER_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/;
const CONTENT_COVER_PATH_REGEX =
  /^content-covers\/(opportunities|resources|skills)\/([a-zA-Z0-9._:-]{1,128})\/([a-zA-Z0-9._-]{1,160}\.(jpg|jpeg|png|webp))$/;

export function getCoverFolderForType(contentType: CoverContentType): CoverFolderName {
  return FOLDER_BY_TYPE[contentType];
}

export function isContentCoverStoragePath(path?: string | null): boolean {
  if (!path || typeof path !== 'string') return false;
  return CONTENT_COVER_PATH_REGEX.test(path.trim());
}

/**
 * Verifies that a Firebase Storage cover path belongs strictly to the expected
 * content type folder and owner UID, with no path traversal segments.
 */
export function isOwnedContentCoverPath(
  path: string | undefined | null,
  contentType: CoverContentType,
  userId: string
): boolean {
  if (!path || typeof path !== 'string' || !userId || typeof userId !== 'string') return false;
  const trimmed = path.trim();
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('//')) return false;
  const match = CONTENT_COVER_PATH_REGEX.exec(trimmed);
  if (!match) return false;
  const [, folder, ownerId, filename] = match;
  return (
    folder === FOLDER_BY_TYPE[contentType] &&
    ownerId === userId &&
    SAFE_COVER_FILENAME_REGEX.test(filename) &&
    filename.length <= 160
  );
}

const PENDING_R2_PATH_REGEX =
  /^pending\/([a-zA-Z0-9._:-]{1,128})\/([a-zA-Z0-9_-]{1,120})\/([a-zA-Z0-9._-]{1,160}\.(jpg|jpeg|png|webp))$/;

export function isPendingR2Path(path?: string | null): boolean {
  if (!path || typeof path !== 'string') return false;
  const trimmed = path.trim();
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('//')) return false;
  return PENDING_R2_PATH_REGEX.test(trimmed);
}

export function extractPendingR2Parts(
  path?: string | null
): { uid: string; submissionId: string; filename: string } | null {
  if (!path || typeof path !== 'string') return null;
  const trimmed = path.trim();
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('//')) return null;
  const match = PENDING_R2_PATH_REGEX.exec(trimmed);
  if (!match) return null;
  const [, uid, submissionId, filename] = match;
  if (!SAFE_COVER_FILENAME_REGEX.test(filename) || filename.length > 160) return null;
  return { uid, submissionId, filename };
}

/**
 * Verifies that a private Cloudflare R2 pending upload key belongs strictly
 * to the authenticated Firebase user UID (and exact submission ID when provided),
 * with no path traversal segments.
 */
export function isOwnedPendingR2Path(
  path: string | undefined | null,
  userId: string,
  expectedSubmissionId?: string
): boolean {
  if (!userId || typeof userId !== 'string') return false;
  const parts = extractPendingR2Parts(path);
  if (!parts) return false;
  if (parts.uid !== userId) return false;
  if (expectedSubmissionId !== undefined && parts.submissionId !== expectedSubmissionId) return false;
  return true;
}

/**
 * Sanitizes an original filename for display metadata only (never used directly
 * as the Storage object key).
 */
export function sanitizeImageFileName(raw?: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[\\/]/g, '_')
    .trim()
    .slice(0, 180);
}

/**
 * Builds a unique, collision-free Storage path organized by content type and owner UID.
 */
export function buildContentCoverStoragePath(
  contentType: CoverContentType,
  userId: string,
  mimeType: string
): string {
  const folder = getCoverFolderForType(contentType);
  const safeUid = userId.replace(/[^a-zA-Z0-9._:-]/g, '');
  if (!safeUid) {
    throw new Error('A valid authenticated user ID is required to upload a cover image.');
  }
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `content-covers/${folder}/${safeUid}/cover_${Date.now()}_${rand}.${ext}`;
}

/**
 * Validates that a URL is safe to store and render as a cover image.
 * Rejects javascript:, data:, blob:, vbscript:, file:, and non-HTTPS URLs.
 */
export function isSafeCoverImageUrl(raw: unknown): { ok: boolean; value?: string; error?: string } {
  if (raw === undefined || raw === null) return { ok: true, value: undefined };
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Cover image URL must be a valid web address.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: '' };
  if (trimmed.length > 1000) {
    return { ok: false, error: 'Cover image URL is too long.' };
  }
  if (/^(javascript|data|vbscript|file|blob|about):/i.test(trimmed)) {
    return { ok: false, error: 'Cover image URL uses an unsupported or unsafe scheme.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Cover image URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Cover image URL must use HTTPS.' };
  }
  return { ok: true, value: parsed.toString() };
}

/**
 * Detects real image MIME type strictly from file signature (magic bytes),
 * preventing spoofed extensions or renamed non-image/executable files.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): CoverImageMimeType | null {
  if (!bytes || bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WEBP: "RIFF" (52 49 46 46) at 0..3 and "WEBP" (57 45 42 50) at 8..11
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

export function getFileExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot < 0 || dot === filename.length - 1) return '';
  return filename.slice(dot + 1).toLowerCase();
}

export interface CoverImageValidationResult {
  valid: boolean;
  detectedMime?: CoverImageMimeType;
  error?: string;
}

/**
 * Full client-side validation: extension, declared MIME (when present),
 * max 5 MB size, non-empty payload, and real binary magic-byte signature.
 */
export async function validateCoverImageFile(file: File): Promise<CoverImageValidationResult> {
  if (!file) {
    return { valid: false, error: 'No image file was selected.' };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'The selected image file is empty.' };
  }

  if (file.size > COVER_IMAGE_MAX_BYTES) {
    return { valid: false, error: 'Cover image must be 5 MB or smaller.' };
  }

  const ext = getFileExtension(file.name || '');
  if (!ext || !(COVER_IMAGE_ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      valid: false,
      error: 'Unsupported file type. Please choose a JPG, JPEG, PNG, or WEBP image.'
    };
  }

  if (file.type && !(COVER_IMAGE_ALLOWED_MIME_TYPES as readonly string[]).includes(file.type)) {
    return {
      valid: false,
      error: 'Unsupported file type. Please choose a JPG, JPEG, PNG, or WEBP image.'
    };
  }

  try {
    const headerBuffer = await file.slice(0, 16).arrayBuffer();
    const detectedMime = detectImageMimeFromBytes(new Uint8Array(headerBuffer));
    if (!detectedMime) {
      return {
        valid: false,
        error:
          'This file does not appear to be a valid JPG, PNG, or WEBP image. Please choose an uncorrupted image file.'
      };
    }

    // Ensure extension matches detected signature category
    const isJpegExt = ext === 'jpg' || ext === 'jpeg';
    if (
      (detectedMime === 'image/jpeg' && !isJpegExt) ||
      (detectedMime === 'image/png' && ext !== 'png') ||
      (detectedMime === 'image/webp' && ext !== 'webp')
    ) {
      return {
        valid: false,
        error:
          'The file extension does not match its actual image format. Please save or export it as JPG, PNG, or WEBP.'
      };
    }

    return { valid: true, detectedMime };
  } catch {
    return {
      valid: false,
      error: 'We could not read the selected image file. Please try another JPG, PNG, or WEBP image.'
    };
  }
}

/**
 * Formats an error thrown by Firebase Storage into a clear, actionable message.
 */
export function formatStorageUploadError(err: any): string {
  const code = String(err?.code || '').toLowerCase();
  if (code.includes('unauthorized') || code.includes('permission-denied')) {
    return 'You do not have permission to upload this image. Please ensure you are signed in and try again.';
  }
  if (code.includes('quota-exceeded')) {
    return 'Image storage is temporarily full. Please try again later or submit without a cover image.';
  }
  if (code.includes('canceled') || code.includes('cancelled')) {
    return 'Image upload was cancelled. Please try again.';
  }
  if (code.includes('retry-limit-exceeded') || code.includes('network')) {
    return 'Image upload timed out due to a network issue. Please check your connection and retry.';
  }
  if (code.includes('invalid-argument') || code.includes('invalid-format')) {
    return 'The selected image format is not supported. Please upload a JPG, PNG, or WEBP image under 5 MB.';
  }
  if (code.includes('bucket-not-found') || code.includes('project-not-found')) {
    return 'Image storage is currently unavailable. You can still submit your content without a cover image.';
  }
  return err?.message || 'Failed to upload cover image. Please retry or submit without an image.';
}
