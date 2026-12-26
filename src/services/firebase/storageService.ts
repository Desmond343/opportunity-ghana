import {
  getStorage,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
  FirebaseStorage
} from 'firebase/storage';
import { app, isFirebaseConfigured } from './config';
import {
  CloudflareR2Service,
  R2_ALLOWED_IMAGE_TYPES,
  R2_MAX_IMAGE_SIZE_BYTES,
  isR2StorageKey,
  validateR2ImageFile
} from '../cloudflareR2Service';
import {
  buildContentCoverStoragePath,
  formatStorageUploadError,
  isContentCoverStoragePath,
  sanitizeImageFileName,
  validateCoverImageFile,
  type CoverContentType
} from '../../utils/coverImageValidation';

export const storage: FirebaseStorage | null = (app && isFirebaseConfigured) ? getStorage(app) : null;
if (storage) {
  try {
    storage.maxUploadRetryTime = 5000;
    storage.maxOperationRetryTime = 5000;
  } catch (e) {
    console.debug('[Storage] Custom retry config ignored:', e);
  }
}

export const ALLOWED_IMAGE_TYPES = R2_ALLOWED_IMAGE_TYPES;
export const MAX_IMAGE_SIZE_BYTES = R2_MAX_IMAGE_SIZE_BYTES;

export function validateImageFile(file: File): { valid: boolean; error?: string } {
  return validateR2ImageFile(file);
}

export interface ContentCoverUploadResult {
  imageUrl: string;
  imageStorageKey: string;
  imageFileName: string;
  imageUploadedAt: string;
}

/**
 * Storage facade routing legacy entity uploads to Cloudflare R2
 * (`VITE_CLOUDFLARE_WORKER_URL`), and dedicated community content cover image
 * uploads directly to Firebase Storage (`content-covers/{type}/{userId}/...`).
 */
export const FirebaseStorageService = {
  getStorageInstance(): FirebaseStorage | null {
    return storage;
  },

  /**
   * Uploads an optional content submission cover image directly to Firebase Storage
   * under `content-covers/{opportunities|resources|skills}/{userId}/{uniqueFile}`.
   */
  async uploadContentCoverImage(params: {
    contentType: CoverContentType;
    userId: string;
    file: File;
    originalFileName?: string;
    onProgress?: (progressPercent: number) => void;
  }): Promise<ContentCoverUploadResult> {
    const { contentType, userId, file, originalFileName, onProgress } = params;
    if (!storage || !isFirebaseConfigured) {
      throw new Error('Firebase Storage is not configured. You can still submit without a cover image.');
    }
    if (!userId || !userId.trim()) {
      throw new Error('You must be signed in to upload a cover image.');
    }

    const validation = await validateCoverImageFile(file);
    if (!validation.valid || !validation.detectedMime) {
      throw new Error(validation.error || 'Please choose a valid JPG, PNG, or WEBP image under 5 MB.');
    }

    const storagePath = buildContentCoverStoragePath(contentType, userId.trim(), validation.detectedMime);
    const displayFileName = sanitizeImageFileName(originalFileName || file.name) || 'cover-image';
    const uploadedAt = new Date().toISOString();
    const storageRef = ref(storage, storagePath);

    try {
      const uploadTask = uploadBytesResumable(storageRef, file, {
        contentType: validation.detectedMime,
        cacheControl: 'public,max-age=31536000',
        customMetadata: {
          ownerId: userId.trim(),
          contentType,
          originalFileName: displayFileName,
          uploadedAt
        }
      });

      await new Promise<void>((resolve, reject) => {
        uploadTask.on(
          'state_changed',
          (snapshot) => {
            if (onProgress && snapshot.totalBytes > 0) {
              const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
              onProgress(Math.min(100, Math.max(1, pct)));
            }
          },
          (error) => reject(error),
          () => resolve()
        );
      });

      const imageUrl = await getDownloadURL(storageRef);
      return {
        imageUrl,
        imageStorageKey: storagePath,
        imageFileName: displayFileName,
        imageUploadedAt: uploadedAt
      };
    } catch (err: any) {
      throw new Error(formatStorageUploadError(err));
    }
  },

  /**
   * Best-effort deletion of a content cover image stored in Firebase Storage.
   * Ignores missing/non-cover paths so cleanup never breaks an already-saved record.
   */
  async deleteContentCoverImage(storagePath?: string | null): Promise<void> {
    if (!storage || !isFirebaseConfigured || !isContentCoverStoragePath(storagePath)) {
      return;
    }
    try {
      const fileRef = ref(storage, storagePath!.trim());
      await deleteObject(fileRef);
    } catch (err: any) {
      const code = String(err?.code || '').toLowerCase();
      if (!code.includes('object-not-found')) {
        console.warn('[Storage] Cover image cleanup skipped:', code || err?.message || err);
      }
    }
  },

  async uploadProfilePicture(
    file: File,
    onProgress?: (progressPercent: number) => void,
    previousKey?: string
  ): Promise<{ imageUrl: string; imagePath: string; storageKey: string; uploadedAt: string }> {
    const res = await CloudflareR2Service.uploadProfilePicture(file, { onProgress, previousKey });
    return {
      imageUrl: res.imageUrl!,
      imagePath: res.storageKey,
      storageKey: res.storageKey,
      uploadedAt: res.uploadedAt
    };
  },

  async uploadSubmissionPhoto(
    submissionId: string,
    file: File,
    onProgress?: (progressPercent: number) => void
  ): Promise<{ storageKey: string; uploadedAt: string }> {
    const res = await CloudflareR2Service.uploadSubmissionImage(submissionId, file, { onProgress });
    return {
      storageKey: res.storageKey,
      uploadedAt: res.uploadedAt
    };
  },

  async uploadOpportunityPhoto(
    opportunityId: string,
    file: File,
    onProgress?: (progressPercent: number) => void
  ): Promise<{ imageUrl: string; imagePath: string; storageKey: string; uploadedAt: string }> {
    const res = await CloudflareR2Service.uploadAdminImage({
      entityType: 'opportunities',
      entityId: opportunityId,
      file,
      onProgress
    });
    return {
      imageUrl: res.imageUrl!,
      imagePath: res.storageKey,
      storageKey: res.storageKey,
      uploadedAt: res.uploadedAt
    };
  },

  async uploadResourcePhoto(
    resourceId: string,
    file: File,
    onProgress?: (progressPercent: number) => void
  ): Promise<{ imageUrl: string; imagePath: string; storageKey: string; uploadedAt: string }> {
    const res = await CloudflareR2Service.uploadAdminImage({
      entityType: 'resources',
      entityId: resourceId,
      file,
      onProgress
    });
    return {
      imageUrl: res.imageUrl!,
      imagePath: res.storageKey,
      storageKey: res.storageKey,
      uploadedAt: res.uploadedAt
    };
  },

  async uploadPublicAsset(
    file: File | Blob,
    filename: string,
    folder: 'logos' | 'banners' | 'stories' = 'logos',
    onProgress?: (progressPercent: number) => void
  ): Promise<string> {
    const asFile = file instanceof File ? file : new File([file], filename, { type: file.type });
    const res = await CloudflareR2Service.uploadAdminImage({
      entityType: folder === 'stories' ? 'stories' : 'public',
      entityId: `${folder}_${Date.now()}`,
      file: asFile,
      onProgress
    });
    return res.imageUrl!;
  },

  /**
   * Deletes an image from Cloudflare R2 (for R2 keys) or falls back to legacy
   * cleanup for pre-existing local/Firebase Storage paths.
   */
  async deleteFile(filePath?: string): Promise<void> {
    if (!filePath || filePath.startsWith('local_') || filePath.startsWith('data:')) {
      return;
    }

    if (isR2StorageKey(filePath)) {
      await CloudflareR2Service.deleteImage(filePath);
      return;
    }

    // Legacy fallback cleanup for pre-existing assets created prior to R2 migration
    if (storage && isFirebaseConfigured) {
      try {
        const fileRef = ref(storage, filePath);
        await deleteObject(fileRef).catch(() => {});
      } catch {}
    }
  }
};
