import { auth } from './firebase/authService';

export const R2_ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/pjpeg',
  'image/x-png'
];

export const R2_MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const DEFAULT_CLOUDFLARE_WORKER_URL = 'https://opportunity-ghana-uploads.kojoasare293.workers.dev';

export type R2AdminEntityType = 'opportunities' | 'resources' | 'skills' | 'public' | 'stories';

export interface R2UploadResult {
  success: true;
  imageUrl?: string;
  publicUrl?: string;
  storageKey: string;
  bucket: 'public' | 'pending';
  contentType: string;
  size: number;
  uploadedAt: string;
  uid?: string;
}

export interface R2ApproveResult {
  success: true;
  id: string;
  approvedImageUrl: string;
  imageUrl: string;
  storageKey: string;
  previousPendingKey?: string;
  approvedAt: string;
}

export function validateR2ImageFile(file: File): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: 'Please select an image file.' };
  }
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  const hasValidExt = /\.(jpe?g|png|webp)$/i.test(name);
  const hasValidMime = R2_ALLOWED_IMAGE_TYPES.includes(mime);

  if (!hasValidMime && !hasValidExt) {
    return {
      valid: false,
      error: 'Unsupported image format. Please choose a JPG, PNG, or WebP image.'
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'The selected image file is empty.' };
  }
  if (file.size > R2_MAX_IMAGE_SIZE_BYTES) {
    return { valid: false, error: 'Image must be 5 MB or smaller.' };
  }
  return { valid: true };
}

function getWorkerBaseUrl(): string {
  let raw = '';
  if (typeof import.meta !== 'undefined' && (import.meta as any).env) {
    raw = (import.meta as any).env.VITE_CLOUDFLARE_WORKER_URL || '';
  }
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed || trimmed.includes('your-') || trimmed.includes('MY_')) {
    return DEFAULT_CLOUDFLARE_WORKER_URL;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_CLOUDFLARE_WORKER_URL;
    }
    return trimmed;
  } catch {
    return DEFAULT_CLOUDFLARE_WORKER_URL;
  }
}

export function isCloudflareR2Configured(): boolean {
  return Boolean(getWorkerBaseUrl());
}

/**
 * Validates that a storage key is safe before sending it in URL parameters (prevents path traversal).
 */
export function isSafeStorageKey(key?: string): boolean {
  if (!key || typeof key !== 'string') return false;
  const trimmed = key.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (
    trimmed.startsWith('/') ||
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes('//') ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return false;
  }
  return /^[a-zA-Z0-9._/-]+$/.test(trimmed);
}

/**
 * Recognizes whether a key belongs to R2 storage (vs legacy local disk `/uploads/...`).
 */
export function isR2StorageKey(key?: string): boolean {
  if (!key || typeof key !== 'string') return false;
  return /^(profiles|pending|opportunities|resources|skills|public|stories)\//.test(key.trim());
}

async function getRequiredIdToken(explicitToken?: string | null, forceRefresh = false): Promise<string> {
  if (explicitToken && typeof explicitToken === 'string' && explicitToken.trim()) {
    return explicitToken.trim();
  }
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to upload or manage images.');
  }
  const token = await currentUser.getIdToken(forceRefresh);
  if (!token) {
    throw new Error('Unable to retrieve your authentication session. Please sign in again.');
  }
  return token;
}

function parseWorkerError(status: number, responseText: string): string {
  const trimmed = (responseText || '').trim();
  if (/^hello\s+world!?$/i.test(trimmed)) {
    return 'The Cloudflare Worker (opportunity-ghana-uploads) is still running the default Hello World script. Deploy the upload endpoints before uploading images.';
  }
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed?.error) return String(parsed.error);
      if (parsed?.message) return String(parsed.message);
    } catch {
      // Non-JSON error response
    }
  }
  if (status === 401) return 'Authentication expired or invalid. Please sign in again.';
  if (status === 403) return 'You do not have permission to perform this image action.';
  if (status === 404) return 'Image upload endpoint not found on the Cloudflare Worker.';
  if (status === 413) return 'Image exceeds the maximum allowed size (5 MB).';
  if (status === 415) return 'Unsupported image format. Please use JPG, PNG, or WebP.';
  return `Image storage request failed (HTTP ${status}). Please try again.`;
}

function uploadWithProgress(
  endpointPath: string,
  formData: FormData,
  token: string,
  onProgress?: (percent: number) => void
): Promise<any> {
  const baseUrl = getWorkerBaseUrl();
  if (!baseUrl) {
    return Promise.reject(
      new Error(
        'Cloudflare R2 upload service is not configured yet. Set VITE_CLOUDFLARE_WORKER_URL in your environment variables.'
      )
    );
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${baseUrl}${endpointPath}`);
    xhr.timeout = 45000;
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0 && onProgress) {
        const pct = Math.round((event.loaded / event.total) * 100);
        onProgress(Math.min(pct, 99));
      }
    };

    xhr.onload = () => {
      const raw = xhr.responseText || '';
      if (xhr.status >= 200 && xhr.status < 300) {
        if (/^hello\s+world!?$/i.test(raw.trim())) {
          reject(new Error(parseWorkerError(xhr.status, raw)));
          return;
        }
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || parsed.success === false || !parsed.storageKey) {
            reject(new Error(parsed?.error || 'Upload service returned an incomplete response.'));
            return;
          }
          if (onProgress) onProgress(100);
          resolve(parsed);
        } catch {
          reject(new Error('Upload service returned an unexpected response format.'));
        }
      } else {
        reject(new Error(parseWorkerError(xhr.status, raw)));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading to Cloudflare R2. Please check your connection and Worker CORS settings, then retry.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Image upload timed out. Please try again.'));
    };

    xhr.send(formData);
  });
}

export const CloudflareR2Service = {
  isConfigured(): boolean {
    return isCloudflareR2Configured();
  },

  /**
   * A. Profile pictures -> PUBLIC_MEDIA (og-public-media), scoped to Firebase UID on the Worker.
   * POST /upload/profile
   */
  async uploadProfilePicture(
    file: File,
    options?: {
      onProgress?: (percent: number) => void;
      token?: string | null;
      previousKey?: string;
    }
  ): Promise<R2UploadResult> {
    const validation = validateR2ImageFile(file);
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid profile image.');
    }
    const token = await getRequiredIdToken(options?.token);

    const formData = new FormData();
    formData.append('file', file, file.name);
    if (options?.previousKey && isSafeStorageKey(options.previousKey)) {
      formData.append('previousKey', options.previousKey);
    }

    const res = await uploadWithProgress('/upload/profile', formData, token, options?.onProgress);
    const resolvedUrl = res.imageUrl || res.publicUrl;
    if (!resolvedUrl) {
      throw new Error('Upload succeeded but no public image URL was returned by the Worker.');
    }
    return {
      success: true,
      imageUrl: resolvedUrl,
      publicUrl: resolvedUrl,
      storageKey: res.storageKey,
      bucket: 'public',
      contentType: res.contentType || file.type,
      size: Number(res.size || file.size),
      uploadedAt: res.uploadedAt || new Date().toISOString(),
      uid: res.uid
    };
  },

  /**
   * B. User-submitted opportunity images -> PENDING_MEDIA (og-pending-uploads, private).
   * POST /upload/submission
   */
  async uploadSubmissionImage(
    submissionId: string,
    file: File,
    options?: {
      onProgress?: (percent: number) => void;
      token?: string | null;
    }
  ): Promise<R2UploadResult> {
    const validation = validateR2ImageFile(file);
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid submission image.');
    }
    const cleanId = (submissionId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanId) {
      throw new Error('A valid submission ID is required before uploading an image.');
    }

    const token = await getRequiredIdToken(options?.token);
    const formData = new FormData();
    formData.append('submissionId', cleanId);
    formData.append('file', file, file.name);

    const res = await uploadWithProgress('/upload/submission', formData, token, options?.onProgress);
    return {
      success: true,
      storageKey: res.storageKey,
      bucket: 'pending',
      contentType: res.contentType || file.type,
      size: Number(res.size || file.size),
      uploadedAt: res.uploadedAt || new Date().toISOString(),
      uid: res.uid
    };
  },

  /**
   * C. Admin/Editor official opportunity, resource, or public media images -> PUBLIC_MEDIA (og-public-media).
   * POST /upload/admin
   */
  async uploadAdminImage(params: {
    entityType: R2AdminEntityType;
    entityId: string;
    file: File;
    onProgress?: (percent: number) => void;
    token?: string | null;
  }): Promise<R2UploadResult> {
    const validation = validateR2ImageFile(params.file);
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid image file.');
    }
    const cleanId = (params.entityId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '') || `item_${Date.now()}`;
    const token = await getRequiredIdToken(params.token);

    const formData = new FormData();
    formData.append('entityType', params.entityType);
    formData.append('entityId', cleanId);
    formData.append('file', params.file, params.file.name);

    const res = await uploadWithProgress('/upload/admin', formData, token, params.onProgress);
    const resolvedUrl = res.imageUrl || res.publicUrl;
    if (!resolvedUrl) {
      throw new Error('Upload succeeded but no public image URL was returned by the Worker.');
    }
    return {
      success: true,
      imageUrl: resolvedUrl,
      publicUrl: resolvedUrl,
      storageKey: res.storageKey,
      bucket: 'public',
      contentType: res.contentType || params.file.type,
      size: Number(res.size || params.file.size),
      uploadedAt: res.uploadedAt || new Date().toISOString(),
      uid: res.uid
    };
  },

  /**
   * Admin/Editor promotes a pending submission image from PENDING_MEDIA -> PUBLIC_MEDIA.
   * POST /approve/:id
   */
  async approvePendingImage(
    submissionId: string,
    options: {
      pendingKey: string;
      entityType?: 'opportunities' | 'resources' | 'skills';
      token?: string | null;
    }
  ): Promise<R2ApproveResult> {
    const baseUrl = getWorkerBaseUrl();
    if (!baseUrl) {
      throw new Error(
        'Cloudflare R2 upload service is not configured yet. Set VITE_CLOUDFLARE_WORKER_URL to approve pending images.'
      );
    }
    const cleanId = (submissionId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanId) {
      throw new Error('Invalid submission ID.');
    }
    if (!isSafeStorageKey(options.pendingKey)) {
      throw new Error('Invalid pending image storage key.');
    }

    const token = await getRequiredIdToken(options.token);
    const resp = await fetch(`${baseUrl}/approve/${encodeURIComponent(cleanId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        pendingKey: options.pendingKey,
        entityType: options.entityType || 'opportunities'
      })
    });

    const raw = await resp.text().catch(() => '');
    if (!resp.ok || /^hello\s+world!?$/i.test(raw.trim())) {
      throw new Error(parseWorkerError(resp.status, raw));
    }
    const data = JSON.parse(raw);
    const approvedUrl = data.approvedImageUrl || data.imageUrl || data.publicUrl;
    if (!approvedUrl || !data.storageKey) {
      throw new Error('Worker did not return an approved image URL and storage key.');
    }
    return {
      success: true,
      id: cleanId,
      approvedImageUrl: approvedUrl,
      imageUrl: approvedUrl,
      storageKey: data.storageKey,
      previousPendingKey: options.pendingKey,
      approvedAt: data.approvedAt || new Date().toISOString()
    };
  },

  /**
   * Authenticated owner (own profile/pending upload) or Admin/Editor deletes an R2 image.
   * DELETE /upload/:key
   */
  async deleteImage(storageKey: string, token?: string | null): Promise<void> {
    if (!isSafeStorageKey(storageKey)) {
      throw new Error('Invalid storage key.');
    }
    const baseUrl = getWorkerBaseUrl();
    if (!baseUrl) {
      throw new Error('Cloudflare R2 upload service is not configured yet.');
    }
    const idToken = await getRequiredIdToken(token);
    const resp = await fetch(`${baseUrl}/upload/${encodeURIComponent(storageKey)}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${idToken}`
      }
    });

    const raw = await resp.text().catch(() => '');
    if (!resp.ok && resp.status !== 404) {
      throw new Error(parseWorkerError(resp.status, raw));
    }
  }
};
