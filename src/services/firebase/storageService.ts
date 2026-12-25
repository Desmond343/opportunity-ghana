import { getStorage, ref, deleteObject, FirebaseStorage } from 'firebase/storage';
import { app, isFirebaseConfigured } from './config';
import {
  CloudflareR2Service,
  R2_ALLOWED_IMAGE_TYPES,
  R2_MAX_IMAGE_SIZE_BYTES,
  isR2StorageKey,
  validateR2ImageFile
} from '../cloudflareR2Service';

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

/**
 * Storage facade routing all image uploads to the Cloudflare R2 Worker
 * (`VITE_CLOUDFLARE_WORKER_URL`), while keeping legacy deletion cleanup intact
 * for pre-existing assets stored outside R2.
 */
export const FirebaseStorageService = {
  getStorageInstance(): FirebaseStorage | null {
    return storage;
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
