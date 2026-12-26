import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../services/authContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ResourcesService } from '../services/resourcesService';
import { OpportunitiesService } from '../services/opportunitiesService';
import { SavedService } from '../services/savedService';
import { listMySubmissions } from '../services/contentSubmissionsService';
import {
  CloudflareR2Service,
  validateR2ImageFile,
  isR2StorageKey
} from '../services/cloudflareR2Service';
import { optimizeImageFile } from '../utils/imageOptimizer';
import { GHANA_REGIONS, EDUCATION_LEVELS } from '../data/categories';
import { Resource, Opportunity, ContentSubmission } from '../types/database';
import {
  User as UserIcon,
  Shield,
  Smartphone,
  Download,
  CheckCircle,
  Bell,
  LogOut,
  MapPin,
  GraduationCap,
  ExternalLink,
  BookOpen,
  Compass,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Bookmark,
  ArrowRight,
  Camera,
  Loader2,
  Trash2,
  RotateCw,
  Edit3,
  Check,
  X,
  FileText
} from 'lucide-react';

interface ProfilePageProps {
  onNavigate: (path: string) => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigate }) => {
  const { currentUser, logout, updateCurrentUserProfile, getIdToken, isFirebaseActive, isAdmin, isEditorOrAdmin } = useAuth();
  const { isInstalled, isInstallable, isIOS, install } = usePWAInstall();

  const [mySubmissions, setMySubmissions] = useState<Resource[]>([]);
  const [myOpportunities, setMyOpportunities] = useState<Opportunity[]>([]);
  const [myCommunitySubmissions, setMyCommunitySubmissions] = useState<ContentSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [savedCount, setSavedCount] = useState<number>(() => SavedService.getSavedIds().length);

  // Profile picture upload state
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [lastSelectedPhoto, setLastSelectedPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoUploadProgress, setPhotoUploadProgress] = useState<number | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoRemoving, setPhotoRemoving] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoSuccess, setPhotoSuccess] = useState<string | null>(null);

  // Inline Edit Profile state
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileForm, setProfileForm] = useState({
    name: '',
    region: '',
    educationLevel: '',
    university: '',
    course: ''
  });

  // Notification preferences state
  const [notifSaving, setNotifSaving] = useState(false);
  const [notifFeedback, setNotifFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const inAppNotifEnabled = currentUser?.notificationPreferences?.inAppSubmissionUpdates !== false;
  const emailNotifEnabled = currentUser?.notificationPreferences?.emailSubmissionUpdates === true;

  const handleToggleNotificationPref = async (
    key: 'inAppSubmissionUpdates' | 'emailSubmissionUpdates',
    nextValue: boolean
  ) => {
    if (!currentUser || notifSaving) return;
    setNotifSaving(true);
    setNotifFeedback(null);
    const nextPrefs = {
      inAppSubmissionUpdates: key === 'inAppSubmissionUpdates' ? nextValue : inAppNotifEnabled,
      emailSubmissionUpdates: key === 'emailSubmissionUpdates' ? nextValue : emailNotifEnabled
    };
    try {
      await updateCurrentUserProfile({ notificationPreferences: nextPrefs });
      setNotifFeedback({ type: 'success', message: 'Notification preferences saved.' });
      setTimeout(() => setNotifFeedback(null), 3500);
    } catch (err: any) {
      setNotifFeedback({
        type: 'error',
        message: err?.message || 'Could not save notification preferences. Please try again.'
      });
    } finally {
      setNotifSaving(false);
    }
  };

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [currentUser?.photoURL]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl && photoPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    setSavedCount(SavedService.getSavedIds().length);
    const handleSavedUpdate = () => {
      setSavedCount(SavedService.getSavedIds().length);
    };
    window.addEventListener('saved-opportunities-changed', handleSavedUpdate);
    return () => window.removeEventListener('saved-opportunities-changed', handleSavedUpdate);
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser) {
      setLoadingSubmissions(true);
      Promise.all([
        ResourcesService.getUserSubmissions(currentUser.id, currentUser.email),
        OpportunitiesService.getUserSubmissions(currentUser.id, currentUser.email),
        getIdToken()
          .then((tok) => (tok ? listMySubmissions(tok).then((r) => r.items || []) : []))
          .catch(() => [])
      ])
        .then(([resItems, oppItems, communityItems]) => {
          setMySubmissions(resItems);
          setMyOpportunities(oppItems);
          setMyCommunitySubmissions(communityItems);
        })
        .catch((err) => console.warn('Failed to load user submissions', err))
        .finally(() => setLoadingSubmissions(false));
    }
  }, [currentUser]);

  const performPhotoUpload = async (fileToUpload: File) => {
    if (!currentUser) return;
    setPhotoError(null);
    setPhotoSuccess(null);
    setPhotoUploading(true);
    setPhotoUploadProgress(5);

    const previousKey = currentUser.photoStorageKey;

    try {
      const result = await CloudflareR2Service.uploadProfilePicture(fileToUpload, {
        previousKey: previousKey && isR2StorageKey(previousKey) ? previousKey : undefined,
        onProgress: (percent) => setPhotoUploadProgress(percent)
      });

      const nextPhotoUrl = result.imageUrl || result.publicUrl;
      if (!nextPhotoUrl) {
        throw new Error('Upload succeeded but no image URL was returned.');
      }

      await updateCurrentUserProfile({
        photoURL: nextPhotoUrl,
        photoStorageKey: result.storageKey
      });

      // Clean up the replaced R2 image only after Firestore update succeeds
      if (previousKey && previousKey !== result.storageKey && isR2StorageKey(previousKey)) {
        CloudflareR2Service.deleteImage(previousKey).catch((err) => {
          console.debug('Previous profile photo cleanup notice:', err);
        });
      }

      if (photoPreviewUrl && photoPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
      setPhotoPreviewUrl(null);
      setLastSelectedPhoto(null);
      setAvatarLoadFailed(false);
      setPhotoSuccess('Profile picture updated successfully.');
      setTimeout(() => setPhotoSuccess(null), 5000);
    } catch (err: any) {
      setPhotoError(err?.message || 'Unable to upload profile picture. Please try again.');
    } finally {
      setPhotoUploading(false);
      setPhotoUploadProgress(null);
      if (photoInputRef.current) {
        photoInputRef.current.value = '';
      }
    }
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoError(null);
    setPhotoSuccess(null);

    const validation = validateR2ImageFile(file);
    if (!validation.valid) {
      setPhotoError(validation.error || 'Please choose a valid JPG, PNG, or WebP image under 5 MB.');
      if (photoInputRef.current) photoInputRef.current.value = '';
      return;
    }

    let uploadReadyFile = file;
    let previewUrl: string | null = null;
    try {
      const optimized = await optimizeImageFile(file, {
        maxWidth: 800,
        maxHeight: 800,
        quality: 0.85,
        convertToWebP: true
      });
      uploadReadyFile = optimized.file;
      previewUrl = optimized.previewUrl;
    } catch {
      previewUrl = URL.createObjectURL(file);
    }

    if (photoPreviewUrl && photoPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoPreviewUrl(previewUrl);
    setLastSelectedPhoto(uploadReadyFile);
    await performPhotoUpload(uploadReadyFile);
  };

  const handleRemovePhoto = async () => {
    if (!currentUser || !currentUser.photoURL) return;
    setPhotoError(null);
    setPhotoSuccess(null);
    setPhotoRemoving(true);

    const oldKey = currentUser.photoStorageKey;
    try {
      await updateCurrentUserProfile({
        photoURL: '',
        photoStorageKey: ''
      });
      if (oldKey && isR2StorageKey(oldKey)) {
        CloudflareR2Service.deleteImage(oldKey).catch((err) => {
          console.debug('Removed profile photo cleanup notice:', err);
        });
      }
      if (photoPreviewUrl && photoPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
      setPhotoPreviewUrl(null);
      setLastSelectedPhoto(null);
      setAvatarLoadFailed(false);
      setPhotoSuccess('Profile picture removed.');
      setTimeout(() => setPhotoSuccess(null), 4000);
    } catch (err: any) {
      setPhotoError(err?.message || 'Unable to remove profile picture right now.');
    } finally {
      setPhotoRemoving(false);
    }
  };

  const handleStartEditProfile = () => {
    if (!currentUser) return;
    setProfileError(null);
    setProfileSuccess(null);
    setProfileForm({
      name: currentUser.name || '',
      region: currentUser.region || '',
      educationLevel: currentUser.educationLevel || '',
      university: currentUser.university || '',
      course: currentUser.course || ''
    });
    setIsEditingProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const trimmedName = profileForm.name.trim();
    if (!trimmedName) {
      setProfileError('Display name cannot be empty.');
      return;
    }

    setProfileSaving(true);
    setProfileError(null);
    setProfileSuccess(null);
    try {
      await updateCurrentUserProfile({
        name: trimmedName,
        region: profileForm.region.trim() || undefined,
        educationLevel: profileForm.educationLevel.trim() || undefined,
        university: profileForm.university.trim() || undefined,
        course: profileForm.course.trim() || undefined
      });
      setIsEditingProfile(false);
      setProfileSuccess('Profile details updated.');
      setTimeout(() => setProfileSuccess(null), 4000);
    } catch (err: any) {
      setProfileError(err?.message || 'Could not save your profile changes. Please try again.');
    } finally {
      setProfileSaving(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-6">
        <div className="w-16 h-16 rounded-3xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-xs">
          <UserIcon className="w-8 h-8" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Your Profile</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Sign in to track applications, save scholarships, manage bookmarks, and customize your opportunity alerts.
          </p>
        </div>
        <div className="flex flex-col gap-2.5">
          <button
            onClick={() => onNavigate('/login')}
            className="w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
          >
            Sign In to Opportunity Ghana
          </button>
          <button
            onClick={() => onNavigate('/signup')}
            className="w-full py-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs transition-all cursor-pointer"
          >
            Create Free Account
          </button>
        </div>
      </div>
    );
  }

  const displayedAvatarUrl = photoPreviewUrl || (!avatarLoadFailed && currentUser.photoURL ? currentUser.photoURL : null);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12 space-y-8">
      {/* Profile Header Card */}
      <div className="bg-white dark:bg-[#141B29] rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-6 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {/* Avatar with upload trigger */}
            <div className="relative group shrink-0">
              <div className="w-16 h-16 rounded-2xl bg-emerald-700 text-white flex items-center justify-center text-xl font-bold shadow-xs overflow-hidden border border-emerald-200/60 dark:border-emerald-800/60">
                {displayedAvatarUrl ? (
                  <img
                    src={displayedAvatarUrl}
                    alt={currentUser.name || 'Profile picture'}
                    className="w-full h-full object-cover"
                    onError={() => setAvatarLoadFailed(true)}
                  />
                ) : (
                  <span>{currentUser.name ? currentUser.name.charAt(0).toUpperCase() : 'U'}</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={photoUploading || photoRemoving}
                title={currentUser.photoURL ? 'Change profile picture' : 'Upload profile picture'}
                aria-label={currentUser.photoURL ? 'Change profile picture' : 'Upload profile picture'}
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300 shadow-xs flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
              >
                {photoUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoFileChange}
                className="hidden"
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 truncate">{currentUser.name}</h1>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                  {currentUser.role}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{currentUser.email}</p>

              {/* Profile picture action links */}
              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={photoUploading || photoRemoving}
                  className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer disabled:opacity-50"
                >
                  {photoUploading
                    ? `Uploading${photoUploadProgress !== null ? ` (${photoUploadProgress}%)` : '...'}`
                    : currentUser.photoURL
                      ? 'Change Photo'
                      : 'Upload Photo'}
                </button>
                {currentUser.photoURL && !photoUploading && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={photoRemoving}
                    className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {photoRemoving ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Trash2 className="w-3 h-3" />
                    )}
                    <span>{photoRemoving ? 'Removing...' : 'Remove'}</span>
                  </button>
                )}
                <span className="text-slate-400 dark:text-slate-500">JPG, PNG, or WebP (max 5 MB)</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {!isEditingProfile && (
              <button
                type="button"
                onClick={handleStartEditProfile}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
            )}
            <button
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-bold transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Upload progress bar */}
        {photoUploading && photoUploadProgress !== null && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span>Uploading profile picture...</span>
              <span>{photoUploadProgress}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-150"
                style={{ width: `${Math.min(100, Math.max(5, photoUploadProgress))}%` }}
              />
            </div>
          </div>
        )}

        {/* Upload status messages */}
        {photoSuccess && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{photoSuccess}</span>
          </div>
        )}

        {photoError && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-300">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>{photoError}</span>
            </div>
            {lastSelectedPhoto && !photoUploading && (
              <button
                type="button"
                onClick={() => performPhotoUpload(lastSelectedPhoto)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold text-[11px] hover:bg-rose-100/60 cursor-pointer shrink-0 self-start sm:self-auto"
              >
                <RotateCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {profileSuccess && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{profileSuccess}</span>
          </div>
        )}

        {/* User Details Grid or Inline Edit Form */}
        {isEditingProfile ? (
          <form onSubmit={handleSaveProfile} className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            {profileError && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{profileError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-300 block">Full Name</label>
                <input
                  type="text"
                  required
                  value={profileForm.name}
                  onChange={(e) => setProfileForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-300 block">Ghana Region</label>
                <select
                  value={profileForm.region}
                  onChange={(e) => setProfileForm((prev) => ({ ...prev, region: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  <option value="">Select region</option>
                  {GHANA_REGIONS.filter((r) => r !== 'All Ghana' && r !== 'Remote / Online').map((reg) => (
                    <option key={reg} value={reg}>
                      {reg}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-300 block">Education Status</label>
                <select
                  value={profileForm.educationLevel}
                  onChange={(e) => setProfileForm((prev) => ({ ...prev, educationLevel: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                >
                  <option value="">Select education level</option>
                  {EDUCATION_LEVELS.filter((lvl) => lvl !== 'All Education Levels').map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-300 block">Institution / University</label>
                <input
                  type="text"
                  value={profileForm.university}
                  onChange={(e) => setProfileForm((prev) => ({ ...prev, university: e.target.value }))}
                  placeholder="e.g. University of Ghana"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-300 block">Course / Field of Study</label>
                <input
                  type="text"
                  value={profileForm.course}
                  onChange={(e) => setProfileForm((prev) => ({ ...prev, course: e.target.value }))}
                  placeholder="e.g. Computer Science, Medicine, Economics"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={profileSaving}
                onClick={() => {
                  setIsEditingProfile(false);
                  setProfileError(null);
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
              <button
                type="submit"
                disabled={profileSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
              >
                {profileSaving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <span className="text-slate-400 dark:text-slate-500 block mb-0.5 font-medium flex items-center gap-1">
                <MapPin className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                Ghana Region
              </span>
              <p className="font-medium text-slate-800 dark:text-slate-200">{currentUser.region || 'Not specified'}</p>
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500 block mb-0.5 font-medium flex items-center gap-1">
                <GraduationCap className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                Education Status
              </span>
              <p className="font-medium text-slate-800 dark:text-slate-200">{currentUser.educationLevel || 'Not specified'}</p>
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500 block mb-0.5 font-medium">
                Institution
              </span>
              <p className="font-medium text-slate-800 dark:text-slate-200">{currentUser.university || 'Not specified'}</p>
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500 block mb-0.5 font-medium">
                Course / Field of Study
              </span>
              <p className="font-medium text-slate-800 dark:text-slate-200">{currentUser.course || 'Not specified'}</p>
            </div>
          </div>
        )}
      </div>

      {/* My Submissions Quick Access */}
      <div className="bg-white dark:bg-[#141B29] rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <FileText className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                My Submissions
              </h3>
              {myCommunitySubmissions.filter((s) => s.status === 'changes_requested').length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold">
                  {myCommunitySubmissions.filter((s) => s.status === 'changes_requested').length} correction
                  {myCommunitySubmissions.filter((s) => s.status === 'changes_requested').length === 1 ? '' : 's'} requested
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {myCommunitySubmissions.length > 0
                ? `You have ${myCommunitySubmissions.length} content submission${myCommunitySubmissions.length === 1 ? '' : 's'}. Track review status or edit items needing corrections.`
                : 'Track opportunities, educational resources, and skills you submit for review.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/my-submissions')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-bold shadow-xs transition-colors self-start sm:self-auto cursor-pointer"
        >
          <span>Manage Submissions</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Saved Opportunities Quick Access */}
      <div className="bg-white dark:bg-[#141B29] rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Bookmark className="w-6 h-6 fill-emerald-700 dark:fill-emerald-400" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Saved Opportunities &amp; Bookmarks
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              You have {savedCount} saved opportunit{savedCount === 1 ? 'y' : 'ies'} bookmarked for deadline tracking.
            </p>
          </div>
        </div>

        <button
          onClick={() => onNavigate('/saved')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition-colors self-start sm:self-auto cursor-pointer"
        >
          <span>View Saved Items</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Submission Notification Preferences */}
      <div
        id="notification-preferences"
        className="bg-white dark:bg-[#141B29] rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-5 transition-colors"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Notification Preferences
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose how you want to be notified about status updates on your submitted content.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/notifications')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors self-start sm:self-auto cursor-pointer"
          >
            <span>View Notification History</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-3">
          {/* In-app toggle */}
          <div className="flex items-start justify-between gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                In-App Submission Notifications
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Receive real-time alerts in the navigation bell when your submissions are received, under review, approved, declined, need corrections, or published.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={inAppNotifEnabled}
              aria-label="Toggle in-app submission notifications"
              disabled={notifSaving}
              onClick={() => handleToggleNotificationPref('inAppSubmissionUpdates', !inAppNotifEnabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                inAppNotifEnabled ? 'bg-[#006B3F]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  inAppNotifEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Email toggle */}
          <div className="flex items-start justify-between gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800">
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Email Notifications for Submissions
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save your preference for submission-status emails. Email delivery for individual submissions is separate from Opportunity Ghana subscription alerts and is not yet active.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={emailNotifEnabled}
              aria-label="Toggle email submission notifications"
              disabled={notifSaving}
              onClick={() => handleToggleNotificationPref('emailSubmissionUpdates', !emailNotifEnabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                emailNotifEnabled ? 'bg-[#006B3F]' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  emailNotifEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {notifFeedback && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
              notifFeedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-900/50'
            }`}
          >
            {notifFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{notifFeedback.message}</span>
          </div>
        )}
      </div>

      {/* Historical Submissions (Read-Only Status Tracking for Existing Records) */}
      {myOpportunities.length > 0 && (
        <div className="bg-white dark:bg-[#141B29] rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-5 transition-colors">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#E8F5EF] dark:bg-emerald-950/50 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center">
                <Compass className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Opportunity Submissions History
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Review status of scholarships, jobs, or programs you previously submitted
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {myOpportunities.map((opp) => {
              const isApproved = opp.submissionStatus === 'approved' || opp.status === 'published';
              const isRejected = opp.submissionStatus === 'rejected' || opp.status === 'rejected';
              const isChanges = opp.submissionStatus === 'changes_requested';

              return (
                <div key={opp.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{opp.title}</h4>
                      <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                        {opp.category}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      {opp.organizationName} • {opp.location} • Deadline: {opp.deadline ? new Date(opp.deadline).toLocaleDateString('en-GB') : 'Rolling'}
                    </p>
                    {opp.rejectionReason && (
                      <p className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 p-2.5 rounded-xl mt-1">
                        <strong>Editorial Note:</strong> {opp.rejectionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isApproved ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1 rounded-full">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Approved & Live
                      </span>
                    ) : isRejected ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 px-3 py-1 rounded-full">
                        <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        Declined
                      </span>
                    ) : isChanges ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-1 rounded-full">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        Changes Requested
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 rounded-full">
                        <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                        Pending Review
                      </span>
                    )}

                    {isApproved && (
                      <button
                        onClick={() => onNavigate(`/opportunities/${opp.slug}`)}
                        className="p-1 text-slate-400 dark:text-slate-500 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                        title="View Public Opportunity"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Historical Resource Submissions (Read-Only Status Tracking for Existing Records) */}
      {mySubmissions.length > 0 && (
        <div className="bg-white dark:bg-[#141B29] rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-5 transition-colors">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-400 flex items-center justify-center">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Resource Submissions History
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Review status of learning courses or certifications you previously submitted
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {mySubmissions.map((sub) => {
              const status = sub.submissionStatus || (sub.status === 'published' ? 'approved' : 'pending');
              return (
                <div key={sub.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">{sub.title}</h4>
                      <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                        {sub.resourceType} • {sub.category}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">{sub.description}</p>
                    {sub.rejectionReason && (
                      <p className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 p-2 rounded-lg mt-1 border border-rose-200 dark:border-rose-900/50">
                        <strong>Editorial Note:</strong> {sub.rejectionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {status === 'approved' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1 rounded-full">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Approved & Live
                      </span>
                    ) : status === 'rejected' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 px-3 py-1 rounded-full">
                        <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        Declined
                      </span>
                    ) : status === 'changes_requested' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-1 rounded-full">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        Changes Requested
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1 rounded-full">
                        <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                        Pending Review
                      </span>
                    )}

                    {status === 'approved' && (
                      <button
                        onClick={() => onNavigate(`/resources/${sub.slug}`)}
                        className="p-1 text-slate-400 dark:text-slate-500 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors"
                        title="View Public Resource"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PWA & Device Status Card */}
      <div className="bg-white dark:bg-[#141B29] rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-4 transition-colors">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-400 flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Opportunity Ghana App Status
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Progressive Web App installation &amp; offline configuration
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700 p-1 flex items-center justify-center shadow-2xs">
              <img src="/icon-192.png" alt="App Icon" className="w-full h-full object-contain rounded-lg" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {isInstalled ? 'App is Installed (Standalone Mode)' : 'Web Browser Mode'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isInstalled
                  ? 'Running seamlessly in full standalone native experience.'
                  : 'Install Opportunity Ghana on your device for fast 1-tap home screen access.'}
              </p>
            </div>
          </div>

          {isInstalled ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold text-xs bg-emerald-100/60 dark:bg-emerald-950/60 px-2.5 py-1 rounded-full">
              <CheckCircle className="w-3.5 h-3.5" /> Installed
            </span>
          ) : isInstallable ? (
            <button
              onClick={() => install()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition-colors shadow-xs"
            >
              <Download className="w-3.5 h-3.5" /> Install Now
            </button>
          ) : (
            <span className="text-xs text-slate-400 font-medium">Ready</span>
          )}
        </div>
      </div>

      {/* Authorized Staff Access (only for authenticated admin / editor accounts) */}
      {isEditorOrAdmin && (
        <div className="bg-white dark:bg-[#141B29] rounded-3xl p-6 sm:p-8 border border-slate-200/90 dark:border-slate-800 shadow-2xs space-y-4 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-400 flex items-center justify-center">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Opportunity Ghana Staff & Editorial Access
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  You are signed in with an authorized <span className="font-semibold text-emerald-700 dark:text-emerald-400 capitalize">{currentUser.role}</span> account.
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('/admin')}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs transition-colors self-start sm:self-auto cursor-pointer"
            >
              Open Admin CMS
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
