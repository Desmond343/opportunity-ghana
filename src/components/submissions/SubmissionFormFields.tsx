import React, { useState, useRef } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, HelpCircle, Loader2, Save, Send, X } from 'lucide-react';
import { OPPORTUNITY_CATEGORIES, SKILL_CATEGORIES } from '../../data/categories';
import { getSafeExternalUrl } from '../../utils/urlValidation';
import { ImageUploadField } from '../common/ImageUploadField';
import { ResourceUrlGuideModal } from './ResourceUrlGuideModal';
import { DynamicOpportunityFormSections, OpportunityBaseFieldValues } from './DynamicOpportunityFormSections';
import {
  DynamicResourceFormSections,
  ResourceBaseFieldValues,
  getResourceTypeIcon
} from './DynamicResourceFormSections';
import {
  ExtraOpportunityFieldKey,
  getOpportunityBaseFieldLabel,
  getOpportunityCategorySchema,
  parseOpportunityAdditionalInfo,
  validateOpportunityExtraFields
} from '../../utils/opportunityCategorySchema';
import {
  ExtraResourceFieldKey,
  SUBMISSION_RESOURCE_TYPE_OPTIONS,
  SubmissionResourceType,
  getResourceBaseFieldLabel,
  getResourceTypeSchema,
  parseResourceAdditionalInfo,
  validateResourceExtraFields
} from '../../utils/resourceTypeSchema';
import { CloudflareR2Service } from '../../services/cloudflareR2Service';
import {
  COVER_IMAGE_HELPER_COPY,
  isOwnedPendingR2Path,
  sanitizeImageFileName
} from '../../utils/coverImageValidation';
import {
  ContentSkillLevel,
  ContentSubmission,
  ContentSubmissionType
} from '../../types/database';
import {
  ManualAcknowledgement,
  SaveDraftPayload,
  SubmitContentPayload,
  submitContent
} from '../../services/contentSubmissionsService';

interface SubmissionFormFieldsProps {
  contentType: ContentSubmissionType;
  acknowledgement?: ManualAcknowledgement;
  defaultEmail?: string;
  defaultName?: string;
  userId?: string;
  getAuthToken: () => Promise<string | null>;
  onBack: () => void;
  onSuccess?: (result: { id: string; contentType: ContentSubmissionType; submittedAt: string }) => void;
  mode?: 'create' | 'edit';
  initialValues?: Partial<ContentSubmission>;
  highlightedFields?: string[];
  existingImageUrl?: string;
  existingImageStorageKey?: string;
  existingPendingImageKey?: string;
  existingImageFileName?: string;
  existingImageUploadedAt?: string;
  onSaveDraft?: (data: SaveDraftPayload) => Promise<{ ok: boolean; error?: string; message?: string }>;
  onResubmit?: (data: SaveDraftPayload) => Promise<{ ok: boolean; error?: string; message?: string }>;
  savingDraft?: boolean;
  resubmitting?: boolean;
  backLabel?: string;
  headingOverride?: string;
  subtitleOverride?: string;
}

const INPUT_CLASS =
  'w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20';

const HIGHLIGHTED_INPUT_CLASS =
  'w-full rounded-xl border-2 border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/20 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/30';

const LABEL_CLASS = 'block text-sm font-semibold text-slate-800 dark:text-slate-100 mb-1.5';
const HINT_CLASS = 'mt-1 text-xs text-slate-500 dark:text-slate-400';

const SKILL_CATEGORY_OPTIONS = SKILL_CATEGORIES.filter((c) => c !== 'All Categories');

const FORM_META: Record<ContentSubmissionType, { heading: string; subtitle: string; submitLabel: string }> = {
  opportunity: {
    heading: 'Submit an Opportunity',
    subtitle: 'Share a verifiable scholarship, job, internship, grant, admission, training programme, or competition.',
    submitLabel: 'Submit Opportunity for Review'
  },
  resource: {
    heading: 'Submit an Educational Resource',
    subtitle: 'Share a course, e-book, PDF, tutorial, video, research report, study guide, or other learning material.',
    submitLabel: 'Submit Resource for Review'
  },
  skill: {
    heading: 'Submit a Skill',
    subtitle: 'Share a practical skill or competency that individuals in Ghana can learn and develop.',
    submitLabel: 'Submit Skill for Review'
  }
};

export const SubmissionFormFields: React.FC<SubmissionFormFieldsProps> = ({
  contentType,
  acknowledgement,
  defaultEmail = '',
  defaultName = '',
  userId,
  getAuthToken,
  onBack,
  onSuccess,
  mode = 'create',
  initialValues,
  highlightedFields = [],
  existingImageUrl,
  existingImageStorageKey,
  existingPendingImageKey,
  existingImageFileName,
  existingImageUploadedAt,
  onSaveDraft,
  onResubmit,
  savingDraft = false,
  resubmitting = false,
  backLabel,
  headingOverride,
  subtitleOverride
}) => {
  const isEditMode = mode === 'edit';
  const meta = FORM_META[contentType];
  const highlightedSet = new Set(highlightedFields);
  const getInputClass = (fieldKey: string) =>
    highlightedSet.has(fieldKey) ? HIGHLIGHTED_INPUT_CLASS : INPUT_CLASS;
  const renderAttentionBadge = (fieldKey: string) =>
    highlightedSet.has(fieldKey) ? (
      <span className="ml-2 inline-flex items-center rounded-full bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200 align-middle">
        Needs attention
      </span>
    ) : null;

  // Shared fields
  const [title, setTitle] = useState(initialValues?.title || '');
  const [category, setCategory] = useState(initialValues?.category || '');
  const [description, setDescription] = useState(initialValues?.description || '');
  const [additionalInfo, setAdditionalInfo] = useState(initialValues?.additionalInfo || '');
  const [contributorName, setContributorName] = useState(initialValues?.contributorName || defaultName);
  const [contributorEmail, setContributorEmail] = useState(initialValues?.contributorEmail || defaultEmail);
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');

  // Opportunity fields (hydrated with backward-compatibility for unstructured additionalInfo)
  const initialParsedOpp =
    contentType === 'opportunity'
      ? parseOpportunityAdditionalInfo(initialValues?.additionalInfo)
      : { extras: {}, notes: '', isStructured: false };
  const [organizationName, setOrganizationName] = useState(initialValues?.organizationName || '');
  const [eligibilityRequirements, setEligibilityRequirements] = useState(initialValues?.eligibilityRequirements || '');
  const [location, setLocation] = useState(initialValues?.location || '');
  const [deadline, setDeadline] = useState(
    initialValues?.deadline && initialValues.deadline.toLowerCase() === 'rolling'
      ? ''
      : initialValues?.deadline || ''
  );
  const [isDeadlineRolling, setIsDeadlineRolling] = useState(
    Boolean(initialValues?.deadline && initialValues.deadline.toLowerCase() === 'rolling')
  );
  const [fundingType, setFundingType] = useState(initialValues?.fundingType || '');
  const [fundingAmount, setFundingAmount] = useState(initialValues?.fundingAmount || '');
  const [applicationUrl, setApplicationUrl] = useState(initialValues?.applicationUrl || '');
  const [sourceUrl, setSourceUrl] = useState(initialValues?.sourceUrl || '');
  const [contactInfo, setContactInfo] = useState(initialValues?.contactInfo || '');
  const [oppExtraFields, setOppExtraFields] = useState<Partial<Record<ExtraOpportunityFieldKey, string>>>(
    initialParsedOpp.extras
  );
  const [oppNotes, setOppNotes] = useState(
    contentType === 'opportunity' ? initialParsedOpp.notes : ''
  );
  const activeOpportunitySchema =
    contentType === 'opportunity' ? getOpportunityCategorySchema(category) : null;

  // Resource fields (hydrated with backward-compatibility for legacy unstructured additionalInfo)
  const initialParsedRes =
    contentType === 'resource'
      ? parseResourceAdditionalInfo(initialValues?.additionalInfo)
      : { resourceType: 'other_material' as SubmissionResourceType, extras: {}, notes: '', isStructured: false };
  const [resourceType, setResourceType] = useState<SubmissionResourceType | ''>(
    contentType === 'resource' && isEditMode
      ? initialParsedRes.resourceType
      : contentType === 'resource' && initialParsedRes.isStructured
      ? initialParsedRes.resourceType
      : ''
  );
  const [resExtraFields, setResExtraFields] = useState<Partial<Record<ExtraResourceFieldKey, string>>>(
    contentType === 'resource' ? initialParsedRes.extras : {}
  );
  const [resNotes, setResNotes] = useState(
    contentType === 'resource' ? initialParsedRes.notes : ''
  );
  const activeResourceSchema =
    contentType === 'resource' ? getResourceTypeSchema(resourceType || undefined) : null;
  const [intendedAudience, setIntendedAudience] = useState(initialValues?.intendedAudience || '');
  const [subjectOrTopic, setSubjectOrTopic] = useState(initialValues?.subjectOrTopic || '');
  const [accessUrl, setAccessUrl] = useState(initialValues?.accessUrl || '');
  const [originalSource, setOriginalSource] = useState(initialValues?.originalSource || '');

  // Skill fields
  const [learningOutcomes, setLearningOutcomes] = useState(initialValues?.learningOutcomes || '');
  const [learningLevel, setLearningLevel] = useState<ContentSkillLevel | ''>(initialValues?.learningLevel || '');
  const [relatedLearningResources, setRelatedLearningResources] = useState(
    initialValues?.relatedLearningResources || ''
  );

  // Optional cover image state (Opportunities, Resources, and Skills -> private Cloudflare R2 PENDING_MEDIA bucket)
  const [savedCover, setSavedCover] = useState<{
    imageUrl?: string;
    imageStorageKey?: string;
    pendingImageKey?: string;
    imageFileName?: string;
    imageUploadedAt?: string;
  }>(() => ({
    imageUrl: existingImageUrl || initialValues?.imageUrl,
    imageStorageKey: existingImageStorageKey || initialValues?.imageStorageKey,
    pendingImageKey: existingPendingImageKey || initialValues?.pendingImageKey,
    imageFileName: existingImageFileName || initialValues?.imageFileName,
    imageUploadedAt: existingImageUploadedAt || initialValues?.imageUploadedAt
  }));
  const [selectedCoverFile, setSelectedCoverFile] = useState<File | null>(null);
  const [selectedCoverOriginalName, setSelectedCoverOriginalName] = useState<string | null>(null);
  const [coverRemoved, setCoverRemoved] = useState(false);
  const [coverUploadProgress, setCoverUploadProgress] = useState<number | null>(null);
  const [coverUploadError, setCoverUploadError] = useState<string | null>(null);
  const [coverUploadSuccess, setCoverUploadSuccess] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverFieldKey, setCoverFieldKey] = useState(0);
  const canonicalSubmissionIdRef = useRef<string>(
    initialValues?.id ||
      (() => {
        const prefix =
          contentType === 'opportunity' ? 'sub_opp' : contentType === 'resource' ? 'sub_res' : 'sub_skl';
        const bytes = new Uint8Array(4);
        if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
          globalThis.crypto.getRandomValues(bytes);
        } else {
          for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
        }
        const hex = Array.from(bytes)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
        return `${prefix}_${Date.now()}_${hex}`;
      })()
  );
  // Tracks an already-uploaded private pending R2 file for the current selected File to prevent duplicate uploads on retry
  type PendingCoverUploadResult = {
    pendingImageKey: string;
    imageFileName: string;
    imageUploadedAt: string;
  };
  const uploadedCoverCacheRef = useRef<{ file: File; result: PendingCoverUploadResult } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [showResubmitConfirm, setShowResubmitConfirm] = useState(false);
  const [showResourceUrlGuide, setShowResourceUrlGuide] = useState(false);
  const resourceUrlGuideButtonRef = useRef<HTMLButtonElement | null>(null);
  const isBusy = submitting || savingDraft || resubmitting || uploadingCover;

  const validateClient = (): string | null => {
    if (title.trim().length < 3) {
      return `${contentType === 'skill' ? 'Skill name' : 'Title'} must be at least 3 characters.`;
    }
    if (!category) {
      return `Please select a ${contentType} category.`;
    }
    if (description.trim().length < 20) {
      return 'Please provide a clear description (at least 20 characters).';
    }

    if (contributorEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contributorEmail.trim())) {
      return 'Please enter a valid email address or leave your contact email blank.';
    }

    if (contentType === 'opportunity') {
      const schema = getOpportunityCategorySchema(category);
      if (!schema) return 'Please select a valid opportunity category.';
      if (organizationName.trim().length < 2) {
        return `Please enter the ${getOpportunityBaseFieldLabel(category, 'organizationName').toLowerCase()}.`;
      }
      if (eligibilityRequirements.trim().length < 10) {
        return `Please enter ${getOpportunityBaseFieldLabel(category, 'eligibilityRequirements').toLowerCase()} (at least 10 characters).`;
      }
      if (location.trim().length < 2) {
        return `Please specify ${getOpportunityBaseFieldLabel(category, 'location').toLowerCase()}.`;
      }
      if (!getSafeExternalUrl(applicationUrl)) {
        return `Please enter a valid public ${getOpportunityBaseFieldLabel(category, 'applicationUrl')} starting with https:// or http://.`;
      }
      if (!getSafeExternalUrl(sourceUrl)) {
        return 'Please enter a valid public source or verification URL starting with https:// or http://.';
      }
      const extraCheck = validateOpportunityExtraFields(category, oppExtraFields, oppNotes);
      if (!extraCheck.ok) {
        return extraCheck.error;
      }
    } else if (contentType === 'resource') {
      if (!resourceType || !getResourceTypeSchema(resourceType)) {
        return 'Please select a Resource Type (for example Courses, E-books and PDFs, or Study Guides and Handbooks).';
      }
      if (!getSafeExternalUrl(accessUrl)) {
        return `Please enter a valid public ${getResourceBaseFieldLabel(resourceType, 'accessUrl')} starting with https:// or http://.`;
      }
      if (originalSource.trim().length < 2) {
        return `Please provide the ${getResourceBaseFieldLabel(resourceType, 'originalSource').toLowerCase()}.`;
      }
      const resExtraCheck = validateResourceExtraFields(resourceType, resExtraFields, resNotes);
      if (!resExtraCheck.ok) {
        return resExtraCheck.error;
      }
    } else {
      if (learningOutcomes.trim().length < 10) {
        return 'Please describe what users can learn or achieve (at least 10 characters).';
      }
      if (!learningLevel) {
        return 'Please select a recommended learning level.';
      }
    }

    return null;
  };

  const ensureSelectedCoverUploaded = async (
    explicitToken?: string | null
  ): Promise<
    | { ok: true; result: { pendingImageKey: string; imageFileName: string; imageUploadedAt: string } | null; newlyUploaded: boolean }
    | { ok: false; error: string }
  > => {
    if (!selectedCoverFile) {
      return { ok: true, result: null, newlyUploaded: false };
    }
    if (uploadedCoverCacheRef.current && uploadedCoverCacheRef.current.file === selectedCoverFile) {
      return { ok: true, result: uploadedCoverCacheRef.current.result, newlyUploaded: false };
    }
    if (!userId) {
      return { ok: false, error: 'Please sign in before uploading a cover image.' };
    }

    setCoverUploadError(null);
    setCoverUploadSuccess(null);
    setUploadingCover(true);
    setCoverUploadProgress(5);
    try {
      const token = explicitToken || (await getAuthToken());
      if (!token) {
        throw new Error('Your sign-in session is required to upload a cover image. Please sign in and try again.');
      }
      const uploadResult = await CloudflareR2Service.uploadSubmissionImage(
        canonicalSubmissionIdRef.current,
        selectedCoverFile,
        {
          token,
          onProgress: (pct) => setCoverUploadProgress(pct)
        }
      );
      const pendingMeta = {
        pendingImageKey: uploadResult.storageKey,
        imageFileName: sanitizeImageFileName(selectedCoverOriginalName || selectedCoverFile.name) || 'cover-image',
        imageUploadedAt: uploadResult.uploadedAt || new Date().toISOString()
      };
      uploadedCoverCacheRef.current = { file: selectedCoverFile, result: pendingMeta };
      setCoverUploadProgress(null);
      setCoverUploadSuccess('Cover image uploaded privately. It will be visible publicly after administrator approval.');
      return { ok: true, result: pendingMeta, newlyUploaded: true };
    } catch (err: any) {
      setCoverUploadProgress(null);
      const msg = err?.message || 'Failed to upload cover image to Cloudflare R2. Please retry or remove it to submit without an image.';
      setCoverUploadError(msg);
      return { ok: false, error: msg };
    } finally {
      setUploadingCover(false);
    }
  };

  const safelyDeleteOldPendingCover = async (oldPendingKey?: string, newPendingKey?: string, token?: string | null) => {
    if (!oldPendingKey || !userId) return;
    if (newPendingKey && oldPendingKey === newPendingKey) return;
    if (initialValues?.publishedEntityId) return;
    if (!isOwnedPendingR2Path(oldPendingKey, userId)) return;
    const authToken = token || (await getAuthToken().catch(() => null));
    if (!authToken) return;
    await CloudflareR2Service.deleteImage(oldPendingKey, authToken).catch(() => {});
  };

  const buildDraftPayload = (
    uploadedCover?: { pendingImageKey: string; imageFileName: string; imageUploadedAt: string } | null
  ): SaveDraftPayload => {
    const payload: SaveDraftPayload = {
      title: title.trim(),
      category,
      description: description.trim(),
      contributorName: contributorName.trim() || undefined,
      contributorEmail: contributorEmail.trim() || undefined
    };

    if (uploadedCover) {
      payload.pendingImageKey = uploadedCover.pendingImageKey;
      payload.imageFileName = uploadedCover.imageFileName;
      payload.imageUploadedAt = uploadedCover.imageUploadedAt;
      if (savedCover.imageUrl) payload.imageUrl = '';
      if (savedCover.imageStorageKey) payload.imageStorageKey = '';
    } else if (coverRemoved) {
      payload.removeImage = true;
      if (savedCover.imageUrl) payload.imageUrl = '';
      if (savedCover.imageStorageKey) payload.imageStorageKey = '';
      if (savedCover.pendingImageKey) payload.pendingImageKey = '';
      if (savedCover.imageFileName) payload.imageFileName = '';
      if (savedCover.imageUploadedAt) payload.imageUploadedAt = '';
    } else {
      if (savedCover.pendingImageKey) payload.pendingImageKey = savedCover.pendingImageKey;
      if (savedCover.imageUrl) payload.imageUrl = savedCover.imageUrl;
      if (savedCover.imageStorageKey) payload.imageStorageKey = savedCover.imageStorageKey;
      if (savedCover.imageFileName) payload.imageFileName = savedCover.imageFileName;
      if (savedCover.imageUploadedAt) payload.imageUploadedAt = savedCover.imageUploadedAt;
    }

    if (contentType === 'opportunity') {
      const serializedExtra = validateOpportunityExtraFields(category, oppExtraFields, oppNotes);
      payload.organizationName = organizationName.trim();
      payload.eligibilityRequirements = eligibilityRequirements.trim();
      payload.location = location.trim();
      payload.deadline = isDeadlineRolling ? 'Rolling' : deadline.trim() || '';
      payload.fundingType = fundingType.trim() || '';
      payload.fundingAmount = fundingAmount.trim() || '';
      payload.applicationUrl = applicationUrl.trim();
      payload.sourceUrl = sourceUrl.trim();
      payload.contactInfo = contactInfo.trim() || '';
      payload.additionalInfo = serializedExtra.ok ? serializedExtra.serialized : oppNotes.trim();
    } else if (contentType === 'resource') {
      const serializedRes = validateResourceExtraFields(
        resourceType || 'other_material',
        resExtraFields,
        resNotes
      );
      payload.intendedAudience = intendedAudience.trim() || '';
      payload.subjectOrTopic = subjectOrTopic.trim() || '';
      payload.accessUrl = accessUrl.trim();
      payload.originalSource = originalSource.trim();
      payload.additionalInfo = serializedRes.ok ? serializedRes.serialized : resNotes.trim();
    } else {
      payload.learningOutcomes = learningOutcomes.trim();
      payload.learningLevel = (learningLevel || undefined) as ContentSkillLevel | undefined;
      payload.relatedLearningResources = relatedLearningResources.trim() || '';
      payload.additionalInfo = additionalInfo.trim() || '';
    }

    return payload;
  };

  const handleSaveChangesClick = async () => {
    if (!onSaveDraft) return;
    setError(null);
    setDraftNotice(null);
    if (contributorEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contributorEmail.trim())) {
      setError('Please enter a valid email address or leave your contact email blank.');
      return;
    }

    const oldPendingKey = savedCover.pendingImageKey;
    const token = await getAuthToken().catch(() => null);
    const uploadCheck = await ensureSelectedCoverUploaded(token);
    if (!uploadCheck.ok) {
      setError(uploadCheck.error);
      return;
    }

    const res = await onSaveDraft(buildDraftPayload(uploadCheck.result));
    if (!res.ok) {
      // Do not keep orphaned newly uploaded pending R2 file when save fails
      if (uploadCheck.newlyUploaded && uploadCheck.result && token) {
        await CloudflareR2Service.deleteImage(uploadCheck.result.pendingImageKey, token).catch(() => {});
        uploadedCoverCacheRef.current = null;
        setCoverUploadSuccess(null);
      }
      setError(res.error || 'Could not save your changes right now. Please try again.');
      return;
    }

    // DB update succeeded — now safely remove previous unreferenced pending R2 file if replaced or removed
    if (uploadCheck.result) {
      await safelyDeleteOldPendingCover(oldPendingKey, uploadCheck.result.pendingImageKey, token);
      setSavedCover({
        pendingImageKey: uploadCheck.result.pendingImageKey,
        imageFileName: uploadCheck.result.imageFileName,
        imageUploadedAt: uploadCheck.result.imageUploadedAt
      });
      setSelectedCoverFile(null);
      setSelectedCoverOriginalName(null);
      setCoverRemoved(false);
      uploadedCoverCacheRef.current = null;
      setCoverFieldKey((k) => k + 1);
    } else if (coverRemoved) {
      await safelyDeleteOldPendingCover(oldPendingKey, undefined, token);
      setSavedCover({});
      setCoverRemoved(false);
      setCoverUploadSuccess(null);
    }

    setDraftNotice(res.message || 'Your changes have been saved. This submission has not been resubmitted yet.');
  };

  const handleConfirmResubmit = async () => {
    if (!onResubmit) return;
    setError(null);
    setDraftNotice(null);

    const oldPendingKey = savedCover.pendingImageKey;
    const token = await getAuthToken().catch(() => null);
    const uploadCheck = await ensureSelectedCoverUploaded(token);
    if (!uploadCheck.ok) {
      setShowResubmitConfirm(false);
      setError(uploadCheck.error);
      return;
    }

    const res = await onResubmit(buildDraftPayload(uploadCheck.result));
    setShowResubmitConfirm(false);
    if (!res.ok) {
      if (uploadCheck.newlyUploaded && uploadCheck.result && token) {
        await CloudflareR2Service.deleteImage(uploadCheck.result.pendingImageKey, token).catch(() => {});
        uploadedCoverCacheRef.current = null;
        setCoverUploadSuccess(null);
      }
      setError(res.error || 'Could not resubmit your submission right now. Please try again.');
      return;
    }

    if (uploadCheck.result) {
      await safelyDeleteOldPendingCover(oldPendingKey, uploadCheck.result.pendingImageKey, token);
    } else if (coverRemoved) {
      await safelyDeleteOldPendingCover(oldPendingKey, undefined, token);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDraftNotice(null);

    const validationError = validateClient();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (isEditMode) {
      setShowResubmitConfirm(true);
      return;
    }

    if (!acknowledgement) {
      setError('Please review and acknowledge the Submission Manual first.');
      return;
    }

    setSubmitting(true);
    let newlyUploadedCover: { pendingImageKey: string; imageFileName: string; imageUploadedAt: string } | null = null;
    try {
      const token = await getAuthToken();
      if (!token) {
        setError(
          'Your Opportunity Ghana account is required to submit content. Sign in or register for free to share opportunities, resources and skills with our community.'
        );
        return;
      }

      // Upload optional cover image to private Cloudflare R2 PENDING_MEDIA bucket only if user selected one
      if (selectedCoverFile) {
        const uploadCheck = await ensureSelectedCoverUploaded(token);
        if (!uploadCheck.ok) {
          setError(uploadCheck.error);
          return;
        }
        newlyUploadedCover = uploadCheck.result;
      }

      const payload: SubmitContentPayload = {
        submissionId: canonicalSubmissionIdRef.current,
        contentType,
        title: title.trim(),
        category,
        description: description.trim(),
        contributorName: contributorName.trim() || undefined,
        contributorEmail: contributorEmail.trim() || undefined,
        website: websiteHoneypot,
        manualAcknowledged: true,
        manualVersion: acknowledgement.manualVersion,
        acknowledgedAt: acknowledgement.acknowledgedAt
      };

      if (newlyUploadedCover) {
        payload.pendingImageKey = newlyUploadedCover.pendingImageKey;
        payload.imageFileName = newlyUploadedCover.imageFileName;
        payload.imageUploadedAt = newlyUploadedCover.imageUploadedAt;
      }

      if (contentType === 'opportunity') {
        const serializedExtra = validateOpportunityExtraFields(category, oppExtraFields, oppNotes);
        if (!serializedExtra.ok) {
          setError(serializedExtra.error);
          return;
        }
        payload.organizationName = organizationName.trim();
        payload.eligibilityRequirements = eligibilityRequirements.trim();
        payload.location = location.trim();
        payload.deadline = isDeadlineRolling ? 'Rolling' : deadline.trim() || undefined;
        payload.fundingType = fundingType.trim() || undefined;
        payload.fundingAmount = fundingAmount.trim() || undefined;
        payload.applicationUrl = applicationUrl.trim();
        payload.sourceUrl = sourceUrl.trim();
        payload.contactInfo = contactInfo.trim() || undefined;
        payload.additionalInfo = serializedExtra.serialized || undefined;
      } else if (contentType === 'resource') {
        const serializedRes = validateResourceExtraFields(
          resourceType || 'other_material',
          resExtraFields,
          resNotes
        );
        if (!serializedRes.ok) {
          setError(serializedRes.error);
          return;
        }
        payload.intendedAudience = intendedAudience.trim() || undefined;
        payload.subjectOrTopic = subjectOrTopic.trim() || undefined;
        payload.accessUrl = accessUrl.trim();
        payload.originalSource = originalSource.trim();
        payload.additionalInfo = serializedRes.serialized || undefined;
      } else {
        payload.learningOutcomes = learningOutcomes.trim();
        payload.learningLevel = learningLevel as ContentSkillLevel;
        payload.relatedLearningResources = relatedLearningResources.trim() || undefined;
        payload.additionalInfo = additionalInfo.trim() || undefined;
      }

      const result = await submitContent(payload, token);

      if (!result.success || !result.id) {
        // Best-effort cleanup so failed submissions never leave orphaned pending images in Cloudflare R2
        if (newlyUploadedCover?.pendingImageKey) {
          await CloudflareR2Service.deleteImage(newlyUploadedCover.pendingImageKey, token).catch(() => {});
          uploadedCoverCacheRef.current = null;
          setCoverUploadSuccess(null);
        }
        setError(result.error || 'Could not submit your content. Please try again.');
        return;
      }

      uploadedCoverCacheRef.current = null;
      onSuccess?.({
        id: result.id,
        contentType,
        submittedAt: result.submittedAt || new Date().toISOString()
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-400 transition cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{backLabel || (isEditMode ? 'Back to My Submissions' : 'Choose a different category')}</span>
          </button>
          <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
            {headingOverride || (isEditMode ? `Edit ${contentType === 'opportunity' ? 'Opportunity' : contentType === 'resource' ? 'Educational Resource' : 'Skill'} Submission` : meta.heading)}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
            {subtitleOverride || (isEditMode ? 'Update the requested details below. Save your draft anytime or resubmit when ready for review.' : meta.subtitle)}
          </p>
        </div>

        {acknowledgement && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Manual v{acknowledgement.manualVersion} acknowledged</span>
          </div>
        )}
      </div>

      {draftNotice && (
        <div
          role="status"
          className="mt-6 flex items-start gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-sm text-emerald-800 dark:text-emerald-200"
        >
          <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-[#006B3F] dark:text-emerald-400" />
          <span>{draftNotice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-3 rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-6" noValidate>
        {/* Hidden honeypot for automated spam prevention */}
        <div className="hidden" aria-hidden="true">
          <label htmlFor="og-website-field">Leave this field empty</label>
          <input
            id="og-website-field"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={websiteHoneypot}
            onChange={(e) => setWebsiteHoneypot(e.target.value)}
          />
        </div>

        {/* Opportunity category-first flow OR shared Resource/Skill header row */}
        {contentType === 'opportunity' ? (
          <>
            <div className="rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-5 sm:p-6 space-y-4">
              <div>
                <label htmlFor="sub-category" className={LABEL_CLASS}>
                  Opportunity Category <span className="text-rose-600">*</span>
                  {renderAttentionBadge('category')}
                </label>
                <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
                  Select a category first so the form displays the exact fields needed for that type of opportunity. Switching category updates the fields immediately while keeping your shared details intact.
                </p>
                <select
                  id="sub-category"
                  required
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setError(null);
                  }}
                  className={getInputClass('category')}
                >
                  <option value="">Select an opportunity category...</option>
                  {OPPORTUNITY_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {activeOpportunitySchema ? (
                <div>
                  <label htmlFor="sub-title" className={LABEL_CLASS}>
                    {getOpportunityBaseFieldLabel(category, 'title')} <span className="text-rose-600">*</span>
                    {renderAttentionBadge('title')}
                  </label>
                  <input
                    id="sub-title"
                    type="text"
                    required
                    maxLength={200}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      activeOpportunitySchema.fields.find((f) => f.key === 'title')?.placeholder ||
                      'e.g. Ghana National Scholarship 2027'
                    }
                    className={getInputClass('title')}
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 p-4 text-xs text-slate-600 dark:text-slate-300">
                  Choose any of the {OPPORTUNITY_CATEGORIES.length} official Opportunity Ghana categories above (for example <strong>Scholarships</strong>, <strong>Jobs</strong>, <strong>Internships</strong>, <strong>Grants</strong>, <strong>Fellowships</strong>, <strong>Admissions</strong>, <strong>Training</strong>, <strong>Competitions</strong>, <strong>Government Programmes</strong>, <strong>Graduate Programmes</strong>, <strong>Study Abroad</strong>, or <strong>Entrepreneurship</strong>) to unlock its tailored submission fields.
                </div>
              )}
            </div>

            {activeOpportunitySchema && (
              <DynamicOpportunityFormSections
                schema={activeOpportunitySchema}
                baseValues={{
                  title,
                  organizationName,
                  location,
                  description,
                  eligibilityRequirements,
                  deadline,
                  fundingType,
                  fundingAmount,
                  applicationUrl,
                  sourceUrl,
                  contactInfo
                }}
                extraValues={oppExtraFields}
                notes={oppNotes}
                isDeadlineRolling={isDeadlineRolling}
                onBaseChange={(key: keyof OpportunityBaseFieldValues, val: string) => {
                  switch (key) {
                    case 'title': setTitle(val); break;
                    case 'organizationName': setOrganizationName(val); break;
                    case 'location': setLocation(val); break;
                    case 'description': setDescription(val); break;
                    case 'eligibilityRequirements': setEligibilityRequirements(val); break;
                    case 'deadline': setDeadline(val); break;
                    case 'fundingType': setFundingType(val); break;
                    case 'fundingAmount': setFundingAmount(val); break;
                    case 'applicationUrl': setApplicationUrl(val); break;
                    case 'sourceUrl': setSourceUrl(val); break;
                    case 'contactInfo': setContactInfo(val); break;
                  }
                }}
                onExtraChange={(key, val) =>
                  setOppExtraFields((prev) => ({ ...prev, [key]: val }))
                }
                onNotesChange={setOppNotes}
                onRollingToggle={(rolling) => {
                  setIsDeadlineRolling(rolling);
                  if (rolling) setDeadline('');
                }}
                highlightedSet={highlightedSet}
                getInputClass={getInputClass}
                renderAttentionBadge={renderAttentionBadge}
              />
            )}
          </>
        ) : contentType === 'resource' ? (
          <>
            <div className="rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-5 sm:p-6 space-y-4">
              <div>
                <label htmlFor="sub-resource-type" className={LABEL_CLASS}>
                  Resource Type <span className="text-rose-600">*</span>
                  {renderAttentionBadge('additionalInfo')}
                </label>
                <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                  Choose what kind of educational resource you are sharing. Courses remain part of Resources, and selecting a type displays the exact relevant fields while keeping your shared entries intact.
                </p>

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {SUBMISSION_RESOURCE_TYPE_OPTIONS.map((opt) => {
                    const Icon = getResourceTypeIcon(opt.value);
                    const isSelected = resourceType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setResourceType(opt.value);
                          setError(null);
                        }}
                        aria-pressed={isSelected}
                        className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                          isSelected
                            ? 'border-[#006B3F] dark:border-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 ring-2 ring-[#006B3F]/15 dark:ring-emerald-400/20'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            isSelected
                              ? 'bg-[#006B3F] text-white dark:bg-emerald-500 dark:text-slate-950'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                            {opt.label}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                            {opt.group === 'courses' ? 'Course, bootcamp or workshop' : opt.shortLabel}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Accessible select kept in sync for keyboard / screen-reader navigation */}
                <select
                  id="sub-resource-type"
                  aria-label="Resource Type"
                  required
                  value={resourceType}
                  onChange={(e) => {
                    setResourceType(e.target.value as SubmissionResourceType | '');
                    setError(null);
                  }}
                  className="sr-only"
                >
                  <option value="">Select a resource type...</option>
                  {SUBMISSION_RESOURCE_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {!activeResourceSchema && (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 p-4 text-xs text-slate-600 dark:text-slate-300">
                  Select one of the 6 resource types above (<strong>Courses</strong>, <strong>E-books and PDFs</strong>, <strong>Tutorials and Educational Videos</strong>, <strong>Research Papers and Reports</strong>, <strong>Study Guides and Handbooks</strong>, or <strong>Other Educational Materials</strong>) to unlock the tailored submission fields.
                </div>
              )}
            </div>

            {activeResourceSchema && (
              <DynamicResourceFormSections
                schema={activeResourceSchema}
                baseValues={{
                  title,
                  category,
                  description,
                  intendedAudience,
                  subjectOrTopic,
                  accessUrl,
                  originalSource
                }}
                extraValues={resExtraFields}
                notes={resNotes}
                onBaseChange={(key: keyof ResourceBaseFieldValues, val: string) => {
                  switch (key) {
                    case 'title': setTitle(val); break;
                    case 'category': setCategory(val); break;
                    case 'description': setDescription(val); break;
                    case 'intendedAudience': setIntendedAudience(val); break;
                    case 'subjectOrTopic': setSubjectOrTopic(val); break;
                    case 'accessUrl': setAccessUrl(val); break;
                    case 'originalSource': setOriginalSource(val); break;
                  }
                }}
                onExtraChange={(key, val) =>
                  setResExtraFields((prev) => ({ ...prev, [key]: val }))
                }
                onNotesChange={setResNotes}
                highlightedSet={highlightedSet}
                getInputClass={getInputClass}
                renderAttentionBadge={renderAttentionBadge}
                renderUrlGuideButton={() => (
                  <button
                    ref={resourceUrlGuideButtonRef}
                    type="button"
                    onClick={() => setShowResourceUrlGuide(true)}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-[#006B3F] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition cursor-pointer"
                  >
                    <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>How to Get a URL for My Resource</span>
                  </button>
                )}
              />
            )}
          </>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="sub-title" className={LABEL_CLASS}>
                Skill Name <span className="text-rose-600">*</span>
                {renderAttentionBadge('title')}
              </label>
              <input
                id="sub-title"
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Python Programming"
                className={getInputClass('title')}
              />
            </div>

            <div>
              <label htmlFor="sub-category" className={LABEL_CLASS}>
                Skill Category{' '}
                <span className="text-rose-600">*</span>
                {renderAttentionBadge('category')}
              </label>
              <select
                id="sub-category"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={getInputClass('category')}
              >
                <option value="">Select a category...</option>
                {SKILL_CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Skill-specific fields */}
        {contentType === 'skill' && (
          <>
            <div>
              <label htmlFor="sub-description" className={LABEL_CLASS}>
                Description <span className="text-rose-600">*</span>
                {renderAttentionBadge('description')}
              </label>
              <textarea
                id="sub-description"
                rows={4}
                required
                maxLength={5000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Define the skill clearly and explain why it matters for careers or businesses in Ghana."
                className={getInputClass('description')}
              />
            </div>

            <div>
              <label htmlFor="sub-outcomes" className={LABEL_CLASS}>
                What Users Can Learn or Achieve <span className="text-rose-600">*</span>
                {renderAttentionBadge('learningOutcomes')}
              </label>
              <textarea
                id="sub-outcomes"
                rows={4}
                required
                maxLength={3000}
                value={learningOutcomes}
                onChange={(e) => setLearningOutcomes(e.target.value)}
                placeholder="Describe practical outcomes, tasks, or career pathways enabled by mastering this skill (one point per line works well)."
                className={getInputClass('learningOutcomes')}
              />
            </div>

            <div>
              <label htmlFor="sub-level" className={LABEL_CLASS}>
                Recommended Learning Level <span className="text-rose-600">*</span>
                {renderAttentionBadge('learningLevel')}
              </label>
              <select
                id="sub-level"
                required
                value={learningLevel}
                onChange={(e) => setLearningLevel(e.target.value as ContentSkillLevel | '')}
                className={getInputClass('learningLevel')}
              >
                <option value="">Select learning level...</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>

            <div>
              <label htmlFor="sub-related-resources" className={LABEL_CLASS}>
                Related Learning Resources <span className="text-slate-400 font-normal">(optional)</span>
                {renderAttentionBadge('relatedLearningResources')}
              </label>
              <textarea
                id="sub-related-resources"
                rows={3}
                maxLength={3000}
                value={relatedLearningResources}
                onChange={(e) => setRelatedLearningResources(e.target.value)}
                placeholder="Optionally list helpful resource titles and https:// links (one per line)."
                className={getInputClass('relatedLearningResources')}
              />
            </div>

            <div>
              <label htmlFor="sub-additional" className={LABEL_CLASS}>
                Additional Information <span className="text-slate-400 font-normal">(optional)</span>
                {renderAttentionBadge('additionalInfo')}
              </label>
              <textarea
                id="sub-additional"
                rows={3}
                maxLength={3000}
                value={additionalInfo}
                onChange={(e) => setAdditionalInfo(e.target.value)}
                placeholder="Any useful tools, certifications, prerequisites, or local demand context."
                className={getInputClass('additionalInfo')}
              />
            </div>
          </>
        )}

        {/* Cover Image (Optional) — Available across Opportunities, Resources, and Skills */}
        <div
          className={`rounded-2xl border p-5 transition-colors ${
            highlightedSet.has('imageUrl')
              ? 'border-2 border-amber-500 dark:border-amber-400 bg-amber-50/30 dark:bg-amber-950/20'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30'
          }`}
        >
          <ImageUploadField
            key={coverFieldKey}
            inputId={`cover-image-upload-${contentType}`}
            label="Cover Image (Optional)"
            optionalTagText=""
            helpText={COVER_IMAGE_HELPER_COPY}
            currentImageUrl={
              savedCover.imageUrl && getSafeExternalUrl(savedCover.imageUrl)
                ? savedCover.imageUrl
                : undefined
            }
            hasPendingPrivateImage={Boolean(savedCover.pendingImageKey)}
            existingFileName={savedCover.imageFileName}
            isRemoved={coverRemoved}
            disabled={isBusy}
            emptyTitle="Add a cover image"
            chooseLabel="Upload Image"
            replaceLabel="Replace Image"
            removeLabel="Remove Image"
            uploadProgress={coverUploadProgress}
            uploadError={coverUploadError}
            uploadSuccess={coverUploadSuccess}
            onRetry={
              selectedCoverFile
                ? () => {
                    ensureSelectedCoverUploaded().catch(() => {});
                  }
                : undefined
            }
            onFileSelect={(file, meta) => {
              setCoverUploadError(null);
              setCoverUploadSuccess(null);
              uploadedCoverCacheRef.current = null;
              if (file) {
                setSelectedCoverFile(file);
                setSelectedCoverOriginalName(meta?.originalFileName || file.name);
                setCoverRemoved(false);
              } else {
                setSelectedCoverFile(null);
                setSelectedCoverOriginalName(null);
              }
            }}
            onRemoveCurrent={() => {
              setCoverUploadError(null);
              setCoverUploadSuccess(null);
              uploadedCoverCacheRef.current = null;
              setSelectedCoverFile(null);
              setSelectedCoverOriginalName(null);
              setCoverRemoved(true);
            }}
          />
          {highlightedSet.has('imageUrl') && (
            <p className="mt-2 text-xs font-bold text-amber-800 dark:text-amber-200">
              An administrator asked you to review this cover image.
            </p>
          )}
        </div>

        {/* Contributor details */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Your Details <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Providing an email helps our editorial team follow up if we need clarification while reviewing your submission.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="sub-contrib-name" className={LABEL_CLASS}>
                Your Name
              </label>
              <input
                id="sub-contrib-name"
                type="text"
                maxLength={160}
                value={contributorName}
                onChange={(e) => setContributorName(e.target.value)}
                placeholder="Optional"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="sub-contrib-email" className={LABEL_CLASS}>
                Contact Email
              </label>
              <input
                id="sub-contrib-email"
                type="email"
                maxLength={254}
                value={contributorEmail}
                onChange={(e) => setContributorEmail(e.target.value)}
                placeholder="you@example.com"
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </div>

        {isEditMode ? (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <strong>Save Changes</strong> keeps your submission in <em>Correction Requested</em> so you can finish later.{' '}
              <strong>Resubmit for Review</strong> sends it back to our editorial team.
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={isBusy}
                onClick={handleSaveChangesClick}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-5 py-3 text-sm font-bold text-slate-800 dark:text-slate-100 transition hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {savingDraft ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving Changes...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>Save Changes</span>
                  </>
                )}
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] px-6 py-3 text-sm font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer shadow-xs"
              >
                {resubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Resubmitting...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 text-[#FCD116]" />
                    <span>Resubmit for Review</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-4 pt-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All submissions are saved as <strong>Pending Review</strong> and verified by an administrator before publication.
            </p>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-amber-500 px-6 py-3.5 text-sm font-bold text-white dark:text-slate-950 transition hover:bg-slate-800 dark:hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Submitting for Review...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>{meta.submitLabel}</span>
                </>
              )}
            </button>
          </div>
        )}
      </form>

      {showResubmitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="resubmit-confirm-title"
            className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 sm:p-7 shadow-2xl space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Send className="w-5 h-5" />
              </div>
              <button
                type="button"
                disabled={resubmitting}
                onClick={() => setShowResubmitConfirm(false)}
                aria-label="Close confirmation"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <h2
                id="resubmit-confirm-title"
                className="text-lg font-extrabold text-slate-900 dark:text-white"
              >
                Resubmit for Review?
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Are you sure you want to resubmit this submission for review? Your updated information will be sent to the Opportunity Ghana review team.
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={resubmitting}
                onClick={() => setShowResubmitConfirm(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resubmitting}
                onClick={handleConfirmResubmit}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {resubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Resubmitting...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5 text-[#FCD116]" />
                    <span>Confirm &amp; Resubmit</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {contentType === 'resource' && (
        <ResourceUrlGuideModal
          isOpen={showResourceUrlGuide}
          onClose={() => setShowResourceUrlGuide(false)}
          returnFocusRef={resourceUrlGuideButtonRef}
        />
      )}
    </div>
  );
};
