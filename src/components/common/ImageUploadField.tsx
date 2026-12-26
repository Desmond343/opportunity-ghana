import React, { useRef, useState, useEffect } from 'react';
import { Image, Upload, Trash2, AlertCircle, Check, Loader2, Sparkles, RotateCw, Lock } from 'lucide-react';
import { optimizeImageFile, formatBytes, OptimizationResult } from '../../utils/imageOptimizer';
import { validateCoverImageFile, COVER_IMAGE_MAX_BYTES } from '../../utils/coverImageValidation';

interface ImageUploadFieldProps {
  label: string;
  currentImageUrl?: string;
  hasPendingPrivateImage?: boolean;
  existingFileName?: string;
  onFileSelect: (file: File | null, meta?: { originalFileName: string; sizeBytes: number }) => void;
  onRemoveCurrent?: () => void;
  uploadProgress?: number | null;
  uploadError?: string | null;
  uploadSuccess?: string | null;
  onRetry?: () => void;
  isRemoved?: boolean;
  disabled?: boolean;
  helpText?: string;
  inputId?: string;
  emptyTitle?: string;
  chooseLabel?: string;
  replaceLabel?: string;
  removeLabel?: string;
  optionalTagText?: string;
}

export const ImageUploadField: React.FC<ImageUploadFieldProps> = ({
  label,
  currentImageUrl,
  hasPendingPrivateImage = false,
  existingFileName,
  onFileSelect,
  onRemoveCurrent = () => {},
  uploadProgress,
  uploadError,
  uploadSuccess,
  onRetry,
  isRemoved = false,
  disabled = false,
  helpText,
  inputId = 'image-upload-input',
  emptyTitle = 'Add an optional banner or photo',
  chooseLabel = 'Choose Photo',
  replaceLabel = 'Replace Photo',
  removeLabel = 'Remove Photo',
  optionalTagText = '(Optional)'
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [selectedFileSize, setSelectedFileSize] = useState<number | null>(null);
  const [existingImgError, setExistingImgError] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [optimizing, setOptimizing] = useState(false);
  const [optStats, setOptStats] = useState<{ original: number; optimized: number; savings: number } | null>(null);

  useEffect(() => {
    setExistingImgError(false);
  }, [currentImageUrl]);

  // Revoke object URL on unmount or when preview changes to avoid memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const clearInputValue = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setValidationError(null);
    setOptStats(null);
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const rawFile = files[0];

    // Strict validation: extension, MIME type, <= 5 MB size, and binary magic bytes
    const check = await validateCoverImageFile(rawFile);
    if (!check.valid) {
      setValidationError(check.error || 'Please choose a valid JPG, JPEG, PNG, or WEBP image under 5 MB.');
      clearInputValue();
      return;
    }

    try {
      setOptimizing(true);
      // Decode image via browser Image() and optimize/compress to WebP for fast loading
      const optResult: OptimizationResult = await optimizeImageFile(rawFile, {
        maxWidth: 1600,
        maxHeight: 1200,
        quality: 0.82,
        convertToWebP: true
      });

      // Double-check optimized output stays within Firebase Storage 5 MB limit
      if (optResult.file.size > COVER_IMAGE_MAX_BYTES) {
        if (optResult.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(optResult.previewUrl);
        }
        setValidationError('Image must be 5 MB or smaller after compression. Please choose a smaller image.');
        clearInputValue();
        return;
      }

      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }

      setPreviewUrl(optResult.previewUrl);
      setSelectedFileName(rawFile.name);
      setSelectedFileSize(optResult.optimizedSizeBytes);
      if (optResult.savingsPercent > 5) {
        setOptStats({
          original: optResult.originalSizeBytes,
          optimized: optResult.optimizedSizeBytes,
          savings: optResult.savingsPercent
        });
      }

      onFileSelect(optResult.file, {
        originalFileName: rawFile.name,
        sizeBytes: optResult.optimizedSizeBytes
      });
    } catch {
      // Never accept undecodable or disguised files if decoding fails
      setValidationError(
        'This file could not be loaded as a valid image. It may be corrupted or in an unsupported format.'
      );
      clearInputValue();
    } finally {
      setOptimizing(false);
    }
  };

  const handleRemove = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setSelectedFileName(null);
    setSelectedFileSize(null);
    setExistingImgError(false);
    setValidationError(null);
    setOptStats(null);
    clearInputValue();
    onFileSelect(null);
    onRemoveCurrent();
  };

  const activeDisplayUrl = previewUrl || (!isRemoved ? currentImageUrl : null);
  const showPendingPrivateState = !previewUrl && !isRemoved && !currentImageUrl && hasPendingPrivateImage;
  const isUploading = uploadProgress !== null && uploadProgress !== undefined && uploadProgress > 0;
  const displayName = selectedFileName || existingFileName || null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="text-sm font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
        >
          <Image className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <span>{label}</span>
          {optionalTagText && (
            <span className="text-xs text-slate-500 dark:text-slate-400 font-normal">
              {optionalTagText}
            </span>
          )}
        </label>
        {(activeDisplayUrl || showPendingPrivateState) && (
          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
            {showPendingPrivateState ? (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Private pending image attached</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>{previewUrl ? 'Ready to upload' : 'Cover image attached'}</span>
              </>
            )}
          </span>
        )}
      </div>

      {helpText && (
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {helpText}
        </p>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        onChange={handleFileChange}
        disabled={disabled || optimizing || isUploading}
        className="sr-only"
        aria-label={`Upload ${label}`}
      />

      {/* Image Preview Box */}
      <div className="relative w-full rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden flex flex-col items-center justify-center min-h-[168px] p-4 transition-colors">
        {optimizing ? (
          <div className="flex flex-col items-center justify-center py-8 space-y-2 text-slate-600 dark:text-slate-300">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-600 dark:text-emerald-400" />
            <p className="text-xs font-semibold">Validating and optimising image for fast loading...</p>
          </div>
        ) : activeDisplayUrl ? (
          <div className="w-full space-y-3">
            <div className="relative w-full aspect-[16/9] sm:h-56 sm:aspect-auto rounded-xl overflow-hidden bg-slate-200/70 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 flex items-center justify-center">
              {!previewUrl && existingImgError ? (
                <div className="flex flex-col items-center justify-center text-center px-4 py-6 space-y-1.5 text-slate-600 dark:text-slate-300">
                  <Image className="w-7 h-7 text-slate-400 dark:text-slate-500" />
                  <p className="text-xs font-semibold">Previously uploaded cover image could not be previewed.</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    You can keep it, replace it with a new image, or remove it.
                  </p>
                </div>
              ) : (
                <img
                  src={activeDisplayUrl}
                  alt={`${label} preview`}
                  className="w-full h-full object-cover"
                  onError={() => {
                    if (!previewUrl) setExistingImgError(true);
                  }}
                />
              )}
              <div className="absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
                <span className="max-w-full truncate px-2.5 py-1 rounded-lg bg-slate-950/75 backdrop-blur-xs text-white text-[11px] font-medium">
                  {previewUrl
                    ? displayName || 'Selected cover image'
                    : displayName
                    ? `Current: ${displayName}`
                    : 'Currently saved cover image'}
                </span>
                {selectedFileSize !== null && (
                  <span className="px-2 py-1 rounded-lg bg-slate-950/75 backdrop-blur-xs text-emerald-200 text-[11px] font-semibold shrink-0">
                    {formatBytes(selectedFileSize)}
                  </span>
                )}
              </div>
            </div>

            {/* File metadata bar */}
            {(displayName || selectedFileSize !== null) && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 px-1">
                <span className="truncate font-medium max-w-[75%]" title={displayName || undefined}>
                  {previewUrl ? 'Selected file: ' : 'Saved file: '}
                  <strong className="text-slate-800 dark:text-slate-100">{displayName || 'Cover image'}</strong>
                </span>
                {selectedFileSize !== null && (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Size: {formatBytes(selectedFileSize)}
                  </span>
                )}
              </div>
            )}

            {/* Optimization Savings Badge */}
            {optStats && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  Optimised by {optStats.savings}% ({formatBytes(optStats.original)} → {formatBytes(optStats.optimized)}) for faster mobile browsing.
                </span>
              </div>
            )}

            {/* Action buttons when image exists */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || isUploading}
                className="px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>{replaceLabel}</span>
              </button>

              <button
                type="button"
                onClick={handleRemove}
                disabled={disabled || isUploading}
                className="px-3.5 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                <span>{removeLabel}</span>
              </button>
            </div>
          </div>
        ) : showPendingPrivateState ? (
          <div className="w-full space-y-3 py-2">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-100">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/60 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-amber-700 dark:text-amber-300" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-bold">Private cover image uploaded (awaiting review)</p>
                <p className="text-[11px] text-amber-800 dark:text-amber-200/90 leading-relaxed">
                  {displayName ? (
                    <>Saved file: <strong>{displayName}</strong>. </>
                  ) : null}
                  Your image is stored privately and will only become public after an administrator approves this submission.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || isUploading}
                className="px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>{replaceLabel}</span>
              </button>
              <button
                type="button"
                onClick={handleRemove}
                disabled={disabled || isUploading}
                className="px-3.5 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                <span>{removeLabel}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="text-center space-y-2.5 py-4 px-2">
            <div className="w-12 h-12 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center mx-auto text-slate-400 dark:text-slate-500 shadow-2xs">
              <Image className="w-6 h-6 text-slate-400 dark:text-slate-500" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{emptyTitle}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                JPG, JPEG, PNG, or WEBP • Maximum 5 MB
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || isUploading}
              className="px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 text-xs font-bold rounded-xl inline-flex items-center gap-2 shadow-2xs transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Upload className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
              <span>{chooseLabel}</span>
            </button>
          </div>
        )}
      </div>

      {/* Progress Bar (Visible during active upload) */}
      {uploadProgress !== null && uploadProgress !== undefined && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-xl space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-900 dark:text-emerald-200">
            <span className="flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 dark:text-emerald-400" />
              <span>Uploading cover image...</span>
            </span>
            <span className="font-bold text-emerald-800 dark:text-emerald-300">{uploadProgress}%</span>
          </div>
          <div className="w-full bg-emerald-200/80 dark:bg-emerald-900/60 rounded-full h-2 overflow-hidden">
            <div
              className="bg-emerald-600 dark:bg-emerald-500 h-full rounded-full transition-all duration-300 ease-out"
              style={{ width: `${Math.max(uploadProgress, 5)}%` }}
            />
          </div>
        </div>
      )}

      {/* Success Message */}
      {uploadSuccess && !validationError && !uploadError && (
        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{uploadSuccess}</span>
        </div>
      )}

      {/* Validation / Upload Error Message with Optional Retry */}
      {(validationError || uploadError) && (
        <div
          role="alert"
          className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{validationError || uploadError}</span>
          </div>
          {!validationError && uploadError && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={disabled}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-900/60 hover:bg-rose-200 text-rose-800 dark:text-rose-100 text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RotateCw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Format and Size Hint */}
      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Supported formats: JPG, JPEG, PNG, WEBP • Maximum size: 5 MB • Automatically optimised for fast viewing
      </p>
    </div>
  );
};
