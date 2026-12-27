import React, { useState, useEffect } from 'react';
import { Opportunity, Resource, Submission, DuplicateMatch, ContentSubmission, Skill } from '../../types/database';
import { OpportunitiesService } from '../../services/opportunitiesService';
import { ResourcesService } from '../../services/resourcesService';
import { SkillsService } from '../../services/skillsService';
import { AdminService } from '../../services/adminService';
import { CloudflareR2Service } from '../../services/cloudflareR2Service';
import { extractPendingR2Parts } from '../../utils/coverImageValidation';
import {
  listAdminContentSubmissions,
  updateAdminContentSubmission,
  publishAdminContentSubmission
} from '../../services/contentSubmissionsService';
import { getSafeExternalUrl } from '../../utils/urlValidation';
import {
  EDITABLE_SUBMISSION_FIELDS_BY_TYPE,
  computeSubmissionFieldChanges,
  getFieldLabel
} from '../../utils/submissionDiff';
import { detectDuplicates } from '../../services/duplicateDetection';
import { useAuth } from '../../services/authContext';
import { OPPORTUNITY_CATEGORIES, RESOURCE_CATEGORIES, SKILL_CATEGORIES } from '../../data/categories';
import {
  ExtraOpportunityFieldKey,
  getOpportunityBaseFieldLabel,
  getOpportunityCategorySchema,
  getOpportunitySubmissionDisplayGroups,
  parseOpportunityAdditionalInfo,
  validateOpportunityExtraFields
} from '../../utils/opportunityCategorySchema';
import {
  ExtraResourceFieldKey,
  RESOURCE_TYPE_SCHEMAS,
  SUBMISSION_RESOURCE_TYPE_OPTIONS,
  SubmissionResourceType,
  getResourceSubmissionDisplayGroups,
  getResourceTypeMeta,
  parseResourceAdditionalInfo,
  validateResourceExtraFields
} from '../../utils/resourceTypeSchema';
import {
  Inbox,
  Compass,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Search,
  ExternalLink,
  Eye,
  Filter,
  ShieldCheck,
  Building,
  MapPin,
  Calendar,
  X,
  Sparkles,
  ChevronDown,
  Layers,
  GraduationCap,
  Briefcase,
  BookOpen,
  DollarSign,
  AlertTriangle,
  Edit3,
  RefreshCw,
  Check,
  FileText,
  Lock,
  RotateCw,
  Lightbulb,
  MessageSquarePlus,
  Bell,
  RotateCcw,
  History,
  GitCompare,
  Image as ImageIcon
} from 'lucide-react';

interface AdminSubmissionsProps {
  onNavigate: (path: string) => void;
}

type UnifiedSubmissionType = 'opportunity' | 'resource' | 'skill' | 'partner';

interface UnifiedSubmissionItem {
  id: string;
  source: 'legacy' | 'community';
  type: UnifiedSubmissionType;
  title: string;
  providerName: string;
  category: string;
  submittedByName: string;
  submittedByEmail: string;
  submittedAt: string;
  status: 'pending' | 'under_review' | 'approved' | 'rejected' | 'changes_requested' | 'resubmitted';
  rejectionReason?: string;
  adminNotes?: string;
  location?: string;
  applicationUrl?: string;
  imageUrl?: string;
  imageStorageKey?: string;
  imageFileName?: string;
  imageUploadedAt?: string;
  pendingImageKey?: string;
  manualVersion?: string;
  acknowledgedAt?: string;
  publishedEntityId?: string;
  lastNotificationEvent?: string;
  lastNotificationStatus?: 'sent' | 'skipped' | 'failed';
  lastNotificationAt?: string;
  lastNotificationError?: string;
  originalOpp?: Opportunity;
  originalRes?: Resource;
  originalPartner?: Submission;
  originalContentSub?: ContentSubmission;
}

function formatNotifFeedback(notification?: { status: 'sent' | 'skipped' | 'failed'; reason?: string; error?: string }): string {
  if (!notification) return '';
  if (notification.status === 'sent') return ' Contributor notification sent.';
  if (notification.status === 'skipped') return ` Notification skipped${notification.reason ? ` (${notification.reason})` : '.'}`;
  return ` Notification failed${notification.error ? ` (${notification.error})` : ''} — review action was saved.`;
}

export const AdminSubmissions: React.FC<AdminSubmissionsProps> = ({ onNavigate }) => {
  const { currentUser, isEditorOrAdmin, getIdToken } = useAuth();

  const [loading, setLoading] = useState(true);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [partnerSubs, setPartnerSubs] = useState<Submission[]>([]);
  const [communitySubs, setCommunitySubs] = useState<ContentSubmission[]>([]);
  const [communityLoadError, setCommunityLoadError] = useState<string | null>(null);

  // Filters
  const [typeFilter, setTypeFilter] = useState<'all' | 'opportunity' | 'resource' | 'skill' | 'partner'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'under_review' | 'resubmitted' | 'approved' | 'rejected' | 'changes_requested'>('pending');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [search, setSearch] = useState('');

  // Review Modal State
  const [selectedItem, setSelectedItem] = useState<UnifiedSubmissionItem | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editFormData, setEditFormData] = useState<any>({});
  const [reviewTab, setReviewTab] = useState<'latest' | 'compare' | 'original' | 'history'>('latest');
  const [previewImgError, setPreviewImgError] = useState(false);

  // Confirmations
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [showRejectConfirm, setShowRejectConfirm] = useState(false);
  const [showChangesConfirm, setShowChangesConfirm] = useState(false);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('');
  const [adminNotesInput, setAdminNotesInput] = useState('');
  const [selectedCorrectionFields, setSelectedCorrectionFields] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [actionNotification, setActionNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Duplicates State
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatch[]>([]);

  const loadAllData = async () => {
    setLoading(true);
    setCommunityLoadError(null);
    try {
      const tokenPromise = isEditorOrAdmin ? getIdToken().catch(() => null) : Promise.resolve(null);
      const [opps, resList, partners, token] = await Promise.all([
        OpportunitiesService.getAll({ includeUnpublished: true }),
        ResourcesService.getAll({ includeUnpublished: true }),
        AdminService.loadSubmissionsFromFirestore(),
        tokenPromise
      ]);
      setOpportunities(opps);
      setResources(resList);
      setPartnerSubs(partners);

      if (token) {
        try {
          const commRes = await listAdminContentSubmissions(token);
          setCommunitySubs(commRes.items || []);
        } catch (commErr: any) {
          console.warn('Failed to load community content submissions:', commErr?.message || commErr);
          setCommunityLoadError(commErr?.message || 'Could not load community submissions queue.');
          setCommunitySubs([]);
        }
      } else {
        setCommunitySubs([]);
      }
    } catch (e) {
      console.error('Failed to load submissions queue:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [isEditorOrAdmin]);

  // Map to unified list
  const unifiedItems: UnifiedSubmissionItem[] = [];

  // 1. Opportunities that are submitted or pending review
  for (const opp of opportunities) {
    const isSub = opp.isUserSubmitted || opp.status === 'pending' || (opp.status as string) === 'pending_review' || opp.submissionStatus !== undefined;
    if (isSub) {
      let status: 'pending' | 'approved' | 'rejected' | 'changes_requested' = 'pending';
      if (opp.submissionStatus === 'approved' || opp.status === 'published') {
        status = 'approved';
      } else if (opp.submissionStatus === 'rejected' || opp.status === 'rejected') {
        status = 'rejected';
      } else if (opp.submissionStatus === 'changes_requested') {
        status = 'changes_requested';
      }

      unifiedItems.push({
        id: opp.id,
        source: 'legacy',
        type: 'opportunity',
        title: opp.title,
        providerName: opp.organizationName || 'Offering Organization',
        category: opp.category,
        submittedByName: opp.submittedByName || opp.createdByName || 'Community Contributor',
        submittedByEmail: opp.submittedByEmail || opp.createdByEmail || 'N/A',
        submittedAt: opp.submittedAt || opp.createdAt,
        status,
        rejectionReason: opp.rejectionReason,
        adminNotes: opp.adminNotes,
        location: opp.location,
        applicationUrl: opp.applicationUrl,
        imageUrl: opp.imageUrl,
        imageStorageKey: opp.imageStorageKey,
        pendingImageKey: opp.pendingImageKey,
        originalOpp: opp
      });
    }
  }

  // 2. Resources that are submitted or pending review
  for (const res of resources) {
    const isSub = res.isUserSubmitted || res.submittedBy || res.status === 'pending' || (res.status as string) === 'pending_review' || res.submissionStatus !== undefined;
    if (isSub) {
      let status: 'pending' | 'approved' | 'rejected' | 'changes_requested' = 'pending';
      if (res.submissionStatus === 'approved' || res.status === 'published' || (res.status as string) === 'approved') {
        status = 'approved';
      } else if (res.submissionStatus === 'rejected' || (res.status as string) === 'rejected') {
        status = 'rejected';
      } else if (res.submissionStatus === 'changes_requested' || (res.status as string) === 'changes_requested') {
        status = 'changes_requested';
      }

      unifiedItems.push({
        id: res.id,
        source: 'legacy',
        type: 'resource',
        title: res.title,
        providerName: res.providerName || 'Learning Provider',
        category: res.category,
        submittedByName: res.submittedByName || res.createdByName || 'Contributor',
        submittedByEmail: res.submittedByEmail || res.createdByEmail || 'N/A',
        submittedAt: res.submittedAt || res.createdAt,
        status,
        rejectionReason: res.rejectionReason,
        adminNotes: res.adminNotes,
        location: res.location || res.format,
        applicationUrl: res.enrollmentUrl,
        imageUrl: res.imageUrl,
        imageStorageKey: res.imageStorageKey,
        pendingImageKey: res.pendingImageKey,
        originalRes: res
      });
    }
  }

  // 3. Partner proposals
  for (const p of partnerSubs) {
    unifiedItems.push({
      id: p.id,
      source: 'legacy',
      type: 'partner',
      title: p.title,
      providerName: p.organizationName,
      category: p.type === 'opportunity' ? 'Partner Opportunity' : 'Partner Resource',
      submittedByName: p.submittedByName,
      submittedByEmail: p.submittedByEmail,
      submittedAt: p.createdAt,
      status: p.status === 'approved' ? 'approved' : p.status === 'rejected' ? 'rejected' : 'pending',
      adminNotes: p.notes,
      originalPartner: p
    });
  }

  // 4. Community Content Submissions (Opportunities, Educational Resources, Skills) from /content_submissions
  for (const cs of communitySubs) {
    unifiedItems.push({
      id: cs.id,
      source: 'community',
      type: cs.contentType,
      title: cs.title,
      providerName:
        cs.contentType === 'opportunity'
          ? cs.organizationName || 'Organization'
          : cs.contentType === 'resource'
          ? cs.originalSource || 'Resource Source'
          : cs.learningLevel
          ? `Level: ${cs.learningLevel.charAt(0).toUpperCase()}${cs.learningLevel.slice(1)}`
          : 'Community Skill',
      category: cs.category,
      submittedByName: cs.contributorName || 'Community Contributor',
      submittedByEmail: cs.contributorEmail || 'Not provided',
      submittedAt: cs.submittedAt || cs.createdAt,
      status: cs.status,
      rejectionReason: cs.rejectionReason,
      adminNotes: cs.adminNotes,
      location:
        cs.contentType === 'opportunity'
          ? cs.location || 'Ghana'
          : cs.contentType === 'resource'
          ? cs.intendedAudience || 'All Learners'
          : 'Skill Entry',
      applicationUrl: cs.applicationUrl || cs.accessUrl || cs.primaryUrl,
      imageUrl: cs.imageUrl,
      imageStorageKey: cs.imageStorageKey,
      imageFileName: cs.imageFileName,
      imageUploadedAt: cs.imageUploadedAt,
      pendingImageKey: cs.pendingImageKey,
      manualVersion: cs.manualVersion,
      acknowledgedAt: cs.acknowledgedAt,
      publishedEntityId: cs.publishedEntityId,
      lastNotificationEvent: cs.lastNotificationEvent,
      lastNotificationStatus: cs.lastNotificationStatus,
      lastNotificationAt: cs.lastNotificationAt,
      lastNotificationError: cs.lastNotificationError,
      originalContentSub: cs
    });
  }

  // Sort newest first
  unifiedItems.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

  // Count metrics dynamically
  const pendingOpportunitiesCount = unifiedItems.filter(
    (i) => i.type === 'opportunity' && i.status === 'pending'
  ).length;

  const pendingResourcesCount = unifiedItems.filter(
    (i) => i.type === 'resource' && i.status === 'pending'
  ).length;

  const pendingSkillsCount = unifiedItems.filter(
    (i) => i.type === 'skill' && i.status === 'pending'
  ).length;

  const pendingPartnerCount = unifiedItems.filter(
    (i) => i.type === 'partner' && i.status === 'pending'
  ).length;

  const totalPendingCount =
    pendingOpportunitiesCount + pendingResourcesCount + pendingSkillsCount + pendingPartnerCount;

  // Filter pipeline
  const filteredSubmissions = unifiedItems.filter((item) => {
    // Type filter
    if (typeFilter !== 'all' && item.type !== typeFilter) return false;

    // Status filter
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;

    // Category filter
    if (categoryFilter !== 'all' && item.category.toLowerCase() !== categoryFilter.toLowerCase()) return false;

    // Date filter
    if (dateFilter !== 'all') {
      const itemDate = new Date(item.submittedAt).getTime();
      const now = Date.now();
      const diffDays = (now - itemDate) / (1000 * 60 * 60 * 24);
      if (dateFilter === 'today' && diffDays > 1) return false;
      if (dateFilter === 'week' && diffDays > 7) return false;
      if (dateFilter === 'month' && diffDays > 30) return false;
    }

    // Search query
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchTitle = item.title.toLowerCase().includes(q);
      const matchProvider = item.providerName.toLowerCase().includes(q);
      const matchSubmitter = item.submittedByName.toLowerCase().includes(q) || item.submittedByEmail.toLowerCase().includes(q);
      const matchCat = item.category.toLowerCase().includes(q);
      if (!matchTitle && !matchProvider && !matchSubmitter && !matchCat) return false;
    }

    return true;
  });

  // Open review modal
  const handleOpenReview = (item: UnifiedSubmissionItem) => {
    setSelectedItem(item);
    setIsEditing(false);
    setPreviewImgError(false);
    setReviewTab(item.status === 'resubmitted' ? 'compare' : 'latest');
    setShowApproveConfirm(false);
    setShowRejectConfirm(false);
    setShowChangesConfirm(false);
    setModalError(null);
    setRejectionReasonInput(item.rejectionReason || '');
    setAdminNotesInput(item.originalContentSub?.correctionInstructions || item.adminNotes || '');
    setSelectedCorrectionFields(
      Array.isArray(item.originalContentSub?.correctionFields)
        ? [...item.originalContentSub!.correctionFields!]
        : []
    );

    // Duplicate detection check
    if (item.source === 'legacy' && item.type === 'opportunity' && item.originalOpp) {
      const publishedOpps = opportunities.filter((o) => o.status === 'published' && o.id !== item.id);
      const matches = detectDuplicates(item.originalOpp, publishedOpps, item.id);
      setDuplicateMatches(matches.filter((m) => m.confidence >= 40));
    } else if (item.source === 'community' && item.type === 'opportunity' && item.originalContentSub) {
      const publishedOpps = opportunities.filter((o) => o.status === 'published');
      const synthetic = {
        id: item.id,
        title: item.originalContentSub.title,
        organizationName: item.originalContentSub.organizationName || '',
        applicationUrl: item.originalContentSub.applicationUrl || ''
      } as Opportunity;
      const matches = detectDuplicates(synthetic, publishedOpps, item.id);
      setDuplicateMatches(matches.filter((m) => m.confidence >= 40));
    } else {
      setDuplicateMatches([]);
    }

    // Set initial edit data
    if (item.source === 'community' && item.originalContentSub) {
      const cs = item.originalContentSub;
      const parsedOpp =
        cs.contentType === 'opportunity'
          ? parseOpportunityAdditionalInfo(cs.additionalInfo)
          : { extras: {}, notes: cs.additionalInfo || '', isStructured: false };
      const parsedRes =
        cs.contentType === 'resource'
          ? parseResourceAdditionalInfo(cs.additionalInfo)
          : { resourceType: 'other_material' as SubmissionResourceType, extras: {}, notes: cs.additionalInfo || '', isStructured: false };
      setEditFormData({
        title: cs.title,
        category: cs.category,
        description: cs.description,
        organizationName: cs.organizationName || '',
        eligibilityRequirements: cs.eligibilityRequirements || '',
        location: cs.location || '',
        deadline: cs.deadline || '',
        fundingType: cs.fundingType || '',
        fundingAmount: cs.fundingAmount || '',
        applicationUrl: cs.applicationUrl || '',
        sourceUrl: cs.sourceUrl || '',
        contactInfo: cs.contactInfo || '',
        intendedAudience: cs.intendedAudience || '',
        subjectOrTopic: cs.subjectOrTopic || '',
        accessUrl: cs.accessUrl || '',
        originalSource: cs.originalSource || '',
        learningOutcomes: cs.learningOutcomes || '',
        learningLevel: cs.learningLevel || 'beginner',
        relatedLearningResources: cs.relatedLearningResources || '',
        additionalInfo: cs.additionalInfo || '',
        oppExtras: parsedOpp.extras,
        oppNotes: parsedOpp.notes,
        resType: parsedRes.resourceType,
        resExtras: parsedRes.extras,
        resNotes: parsedRes.notes
      });
    } else if (item.type === 'opportunity' && item.originalOpp) {
      setEditFormData({
        title: item.originalOpp.title,
        organizationName: item.originalOpp.organizationName,
        category: item.originalOpp.category,
        location: item.originalOpp.location,
        deadline: item.originalOpp.deadline,
        applicationUrl: item.originalOpp.applicationUrl,
        description: item.originalOpp.description
      });
    } else if (item.type === 'resource' && item.originalRes) {
      setEditFormData({
        title: item.originalRes.title,
        providerName: item.originalRes.providerName,
        category: item.originalRes.category,
        enrollmentUrl: item.originalRes.enrollmentUrl,
        description: item.originalRes.description
      });
    }
  };

  // Save edits to a community content submission without publishing yet
  const handleSaveCommunityEdits = async () => {
    if (!selectedItem || selectedItem.source !== 'community' || !isEditorOrAdmin) return;
    setIsProcessing(true);
    setModalError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');
      const { oppExtras, oppNotes, resType, resExtras, resNotes, ...restEdit } = editFormData;
      const payloadToSave: Record<string, any> = {
        ...restEdit,
        adminNotes: adminNotesInput.trim()
      };
      if (selectedItem.type === 'opportunity') {
        const extraCheck = validateOpportunityExtraFields(
          editFormData.category || selectedItem.category,
          (oppExtras || {}) as Partial<Record<ExtraOpportunityFieldKey, string>>,
          oppNotes || ''
        );
        if (!extraCheck.ok) {
          throw new Error(extraCheck.error);
        }
        payloadToSave.additionalInfo = extraCheck.serialized;
      } else if (selectedItem.type === 'resource') {
        const resCheck = validateResourceExtraFields(
          resType || 'other_material',
          (resExtras || {}) as Partial<Record<ExtraResourceFieldKey, string>>,
          resNotes || ''
        );
        if (!resCheck.ok) {
          throw new Error(resCheck.error);
        }
        payloadToSave.additionalInfo = resCheck.serialized;
      }
      const res = await updateAdminContentSubmission(token, selectedItem.id, payloadToSave);
      if (res.item) {
        setSelectedItem({
          ...selectedItem,
          title: res.item.title,
          category: res.item.category,
          adminNotes: res.item.adminNotes,
          originalContentSub: res.item
        });
      }
      setIsEditing(false);
      setActionNotification({ message: 'Changes saved to submission record.', type: 'success' });
      setTimeout(() => setActionNotification(null), 4000);
      await loadAllData();
    } catch (err: any) {
      setModalError(err?.message || 'Could not save changes.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Mark Under Review (community submissions)
  const handleMarkUnderReview = async () => {
    if (!selectedItem || selectedItem.source !== 'community' || !isEditorOrAdmin) return;
    setIsProcessing(true);
    setModalError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');
      const res = await updateAdminContentSubmission(token, selectedItem.id, {
        status: 'under_review',
        adminNotes: adminNotesInput.trim()
      });
      if (res.item) {
        setSelectedItem({
          ...selectedItem,
          status: res.item.status,
          adminNotes: res.item.adminNotes,
          lastNotificationEvent: res.item.lastNotificationEvent,
          lastNotificationStatus: res.item.lastNotificationStatus,
          lastNotificationAt: res.item.lastNotificationAt,
          lastNotificationError: res.item.lastNotificationError,
          originalContentSub: res.item
        });
      }
      setActionNotification({
        message: `Submission marked as Under Review.${formatNotifFeedback(res.notification)}`,
        type: 'success'
      });
      setTimeout(() => setActionNotification(null), 5000);
      await loadAllData();
    } catch (err: any) {
      setModalError(err?.message || 'Unable to mark submission as Under Review.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Request Corrections (community submissions)
  const handleRequestChanges = async () => {
    if (!selectedItem || selectedItem.source !== 'community' || !isEditorOrAdmin) return;
    if (adminNotesInput.trim().length < 5) {
      setModalError('Please describe the corrections requested (at least 5 characters).');
      return;
    }
    setIsProcessing(true);
    setModalError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');
      const res = await updateAdminContentSubmission(token, selectedItem.id, {
        status: 'changes_requested',
        adminNotes: adminNotesInput.trim(),
        correctionInstructions: adminNotesInput.trim(),
        correctionFields: selectedCorrectionFields
      });
      setActionNotification({
        message: `Corrections requested. Submission moved to Changes Requested.${formatNotifFeedback(res.notification)}`,
        type: 'success'
      });
      setTimeout(() => setActionNotification(null), 5000);
      setShowChangesConfirm(false);
      setSelectedItem(null);
      await loadAllData();
    } catch (err: any) {
      setModalError(err?.message || 'Unable to request corrections.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Approve & Publish
  const handleApproveAndPublish = async () => {
    if (!selectedItem || !currentUser || !isEditorOrAdmin) return;

    setIsProcessing(true);
    setModalError(null);
    try {
      // Community content_submissions publishing path
      if (selectedItem.source === 'community' && selectedItem.originalContentSub) {
        const token = await getIdToken();
        if (!token) throw new Error('Authentication session expired. Please sign in again.');

        // Promote private PENDING_MEDIA image -> PUBLIC_MEDIA before publishing community submission
        const { oppExtras, oppNotes, resType, resExtras, resNotes, ...restEdit } = editFormData;
        const adminUpdates: Record<string, any> = isEditing
          ? { ...restEdit, adminNotes: adminNotesInput.trim() }
          : adminNotesInput.trim() !== (selectedItem.adminNotes || '')
          ? { adminNotes: adminNotesInput.trim() }
          : {};
        if (isEditing && selectedItem.type === 'opportunity') {
          const extraCheck = validateOpportunityExtraFields(
            editFormData.category || selectedItem.category,
            (oppExtras || {}) as Partial<Record<ExtraOpportunityFieldKey, string>>,
            oppNotes || ''
          );
          if (!extraCheck.ok) {
            throw new Error(extraCheck.error);
          }
          adminUpdates.additionalInfo = extraCheck.serialized;
        } else if (isEditing && selectedItem.type === 'resource') {
          const resCheck = validateResourceExtraFields(
            resType || 'other_material',
            (resExtras || {}) as Partial<Record<ExtraResourceFieldKey, string>>,
            resNotes || ''
          );
          if (!resCheck.ok) {
            throw new Error(resCheck.error);
          }
          adminUpdates.additionalInfo = resCheck.serialized;
        }

        if (selectedItem.pendingImageKey) {
          const entityType =
            selectedItem.type === 'resource'
              ? 'resources'
              : selectedItem.type === 'skill'
              ? 'skills'
              : 'opportunities';
          const promoted = await CloudflareR2Service.approvePendingImage(selectedItem.id, {
            pendingKey: selectedItem.pendingImageKey,
            entityType,
            token
          });
          adminUpdates.imageUrl = promoted.approvedImageUrl;
          adminUpdates.imageStorageKey = promoted.storageKey;
          adminUpdates.pendingImageKey = '';
          adminUpdates.imageUploadedAt = promoted.approvedAt;
        }

        if (Object.keys(adminUpdates).length > 0) {
          await updateAdminContentSubmission(token, selectedItem.id, adminUpdates);
        }

        const pubRes = await publishAdminContentSubmission(token, selectedItem.id);

        // Keep local public SkillsService cache in sync without double-writing to Firestore
        if (pubRes.collection === 'skills' && pubRes.publishedEntity) {
          try {
            SkillsService.cachePublishedSkill(pubRes.publishedEntity as Skill);
          } catch {}
        }

        setActionNotification({
          message: `Submission approved and published to ${pubRes.collection}! It is now live on Opportunity Ghana.${formatNotifFeedback(pubRes.notification)}`,
          type: 'success'
        });
        setTimeout(() => setActionNotification(null), 6000);
        setShowApproveConfirm(false);
        setSelectedItem(null);
        await loadAllData();
        return;
      }

      const adminCreds = {
        uid: currentUser.id,
        email: currentUser.email,
        name: currentUser.name || 'Administrator'
      };

      // Promote private PENDING_MEDIA image -> PUBLIC_MEDIA before publishing
      let promotedMediaFields: Record<string, any> | undefined;
      if (
        (selectedItem.type === 'opportunity' || selectedItem.type === 'resource') &&
        selectedItem.pendingImageKey
      ) {
        const entityType = selectedItem.type === 'resource' ? 'resources' : 'opportunities';
        const promoted = await CloudflareR2Service.approvePendingImage(selectedItem.id, {
          pendingKey: selectedItem.pendingImageKey,
          entityType
        });
        promotedMediaFields = {
          imageUrl: promoted.approvedImageUrl,
          approvedImageUrl: promoted.approvedImageUrl,
          imageStorageKey: promoted.storageKey,
          imagePath: promoted.storageKey,
          pendingImageKey: null,
          imageUploadedAt: promoted.approvedAt
        };
      }

      if (selectedItem.type === 'opportunity') {
        const baseEdits = isEditing ? editFormData : undefined;
        const editedData = promotedMediaFields
          ? { ...(baseEdits || {}), ...promotedMediaFields }
          : baseEdits;
        await OpportunitiesService.reviewSubmission(
          selectedItem.id,
          'approved',
          adminCreds,
          undefined,
          adminNotesInput.trim() || undefined,
          editedData
        );
      } else if (selectedItem.type === 'resource') {
        const baseEdits = isEditing ? editFormData : undefined;
        const editedData = promotedMediaFields
          ? { ...(baseEdits || {}), ...promotedMediaFields }
          : baseEdits;
        await ResourcesService.reviewSubmission(
          selectedItem.id,
          'approved',
          adminCreds,
          undefined,
          adminNotesInput.trim() || undefined,
          editedData
        );
      } else if (selectedItem.type === 'partner') {
        AdminService.updateSubmissionStatus(selectedItem.id, 'approved', adminNotesInput || 'Approved proposal');
      }

      setActionNotification({
        message: promotedMediaFields
          ? 'Pending image promoted to public storage, and submission approved and published!'
          : 'Submission approved and published successfully. It is now live on Opportunity Ghana!',
        type: 'success'
      });
      setTimeout(() => setActionNotification(null), 5000);

      setShowApproveConfirm(false);
      setSelectedItem(null);
      await loadAllData();
    } catch (err: any) {
      console.error('Approval failed:', err);
      const message = err?.message || 'Unable to publish this submission. Please try again.';
      setModalError(message);
      setActionNotification({ message, type: 'error' });
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Reject
  const handleRejectSubmission = async () => {
    if (!selectedItem || !currentUser || !isEditorOrAdmin) return;

    if (!rejectionReasonInput.trim()) {
      setModalError('Please provide a reason for rejecting this submission.');
      return;
    }

    setIsProcessing(true);
    setModalError(null);
    try {
      let notifSuffix = '';
      if (selectedItem.source === 'community') {
        const token = await getIdToken();
        if (!token) throw new Error('Authentication session expired. Please sign in again.');
        const res = await updateAdminContentSubmission(token, selectedItem.id, {
          status: 'rejected',
          rejectionReason: rejectionReasonInput.trim(),
          adminNotes: adminNotesInput.trim()
        });
        notifSuffix = formatNotifFeedback(res.notification);
      } else {
        const adminCreds = {
          uid: currentUser.id,
          email: currentUser.email,
          name: currentUser.name || 'Administrator'
        };

        if (selectedItem.type === 'opportunity') {
          await OpportunitiesService.reviewSubmission(
            selectedItem.id,
            'rejected',
            adminCreds,
            rejectionReasonInput.trim(),
            adminNotesInput.trim() || undefined
          );
        } else if (selectedItem.type === 'resource') {
          await ResourcesService.reviewSubmission(
            selectedItem.id,
            'rejected',
            adminCreds,
            rejectionReasonInput.trim(),
            adminNotesInput.trim() || undefined
          );
        } else if (selectedItem.type === 'partner') {
          AdminService.updateSubmissionStatus(selectedItem.id, 'rejected', rejectionReasonInput.trim());
        }
      }

      setActionNotification({
        message: `Submission rejected and recorded in database. It remains unpublished.${notifSuffix}`,
        type: 'success'
      });
      setTimeout(() => setActionNotification(null), 5000);

      setShowRejectConfirm(false);
      setSelectedItem(null);
      await loadAllData();
    } catch (err: any) {
      console.error('Rejection failed:', err);
      const message = err?.message || 'Unable to reject submission. Please try again.';
      setModalError(message);
      setActionNotification({ message, type: 'error' });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Stats (Requirement 4, 19) */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-2xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-[#E8F5EF] text-[#006B3F] border border-emerald-200 flex items-center justify-center font-bold">
                <Inbox className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  Submissions & Verification Queue
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Review user and organization submissions before publishing live to Opportunity Ghana.
                </p>
              </div>
            </div>
          </div>

          {/* Quick Refresh */}
          <button
            onClick={loadAllData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>

        {/* Counter KPI Tiles (Requirement 4 & 19: Live count from actual database) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div
            onClick={() => setStatusFilter('pending')}
            className={`p-4 rounded-2xl border transition-all cursor-pointer ${
              statusFilter === 'pending'
                ? 'bg-amber-50/80 border-amber-300 ring-2 ring-amber-400/20 shadow-xs'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                Pending Reviews
              </span>
              <Clock className="w-4 h-4 text-amber-600 animate-pulse" />
            </div>
            <p className="text-2xl sm:text-3xl font-black text-amber-700 mt-2">
              {totalPendingCount}
            </p>
            <p className="text-[10px] text-amber-900 font-medium mt-1">
              {pendingOpportunitiesCount} opps • {pendingResourcesCount} resources • {pendingSkillsCount} skills
            </p>
          </div>

          <div
            onClick={() => {
              setTypeFilter('opportunity');
              setStatusFilter('pending');
            }}
            className="p-4 bg-slate-50 rounded-2xl border border-slate-200 hover:bg-slate-100/70 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Pending Opps
              </span>
              <Compass className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-2">
              {pendingOpportunitiesCount}
            </p>
            <p className="text-[10px] text-slate-500 mt-1">Scholarships, jobs & grants</p>
          </div>

          <div
            onClick={() => {
              setTypeFilter('skill');
              setStatusFilter('pending');
            }}
            className="p-4 bg-slate-50 rounded-2xl border border-slate-200 hover:bg-slate-100/70 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Pending Skills
              </span>
              <Lightbulb className="w-4 h-4 text-slate-400" />
            </div>
            <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-2">
              {pendingSkillsCount}
            </p>
            <p className="text-[10px] text-slate-500 mt-1">{pendingResourcesCount} pending resources</p>
          </div>

          <div
            onClick={() => setStatusFilter('approved')}
            className={`p-4 rounded-2xl border transition-all cursor-pointer ${
              statusFilter === 'approved'
                ? 'bg-emerald-50 border-emerald-300 ring-2 ring-emerald-400/20 shadow-xs'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                Published & Live
              </span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl sm:text-3xl font-black text-emerald-700 mt-2">
              {unifiedItems.filter((i) => i.status === 'approved').length}
            </p>
            <p className="text-[10px] text-emerald-800 mt-1">Approved submissions</p>
          </div>
        </div>
      </div>

      {actionNotification && (
        <div
          className={`p-4 rounded-2xl text-xs font-semibold flex items-center gap-2 border shadow-xs animate-in fade-in ${
            actionNotification.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
              : 'bg-rose-50 text-rose-900 border-rose-200'
          }`}
        >
          {actionNotification.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span className="flex-1">{actionNotification.message}</span>
          <button
            type="button"
            onClick={() => setActionNotification(null)}
            className="p-0.5 rounded hover:bg-black/5 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {communityLoadError && (
        <div className="p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-2 border bg-amber-50 text-amber-900 border-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{communityLoadError}</span>
        </div>
      )}

      {/* Filter and Control Bar (Requirement 18: Filters by Status, Type, Category, Date) */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/90 shadow-2xs space-y-4">
        {/* Top Filter Buttons for Type & Status */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          {/* Status Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'pending', label: 'Pending Review', count: totalPendingCount },
              { id: 'under_review', label: 'Under Review', count: unifiedItems.filter((i) => i.status === 'under_review').length },
              { id: 'resubmitted', label: 'Resubmitted', count: unifiedItems.filter((i) => i.status === 'resubmitted').length },
              { id: 'changes_requested', label: 'Changes Requested', count: unifiedItems.filter((i) => i.status === 'changes_requested').length },
              { id: 'approved', label: 'Approved & Published', count: unifiedItems.filter((i) => i.status === 'approved').length },
              { id: 'rejected', label: 'Rejected', count: unifiedItems.filter((i) => i.status === 'rejected').length },
              { id: 'all', label: 'All Submissions', count: unifiedItems.length }
            ].map((st) => (
              <button
                key={st.id}
                onClick={() => setStatusFilter(st.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  statusFilter === st.id
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <span>{st.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    statusFilter === st.id ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {st.count}
                </span>
              </button>
            ))}
          </div>

          {/* Type Filter Pills */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            {[
              { id: 'all', label: 'All Types' },
              { id: 'opportunity', label: 'Opportunities' },
              { id: 'resource', label: 'Resources' },
              { id: 'skill', label: 'Skills' },
              { id: 'partner', label: 'Partners' }
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTypeFilter(t.id as any)}
                className={`px-2.5 py-1 rounded-lg text-xs transition-all cursor-pointer ${
                  typeFilter === t.id
                    ? 'bg-white text-slate-900 font-bold shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search, Category, and Date Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {/* Search Input */}
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, provider, submitter name or email..."
              className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Category Filter */}
          <div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none"
            >
              <option value="all">All Categories</option>
              {OPPORTUNITY_CATEGORIES.map((c) => (
                <option key={`opp-${c.id}`} value={c.name}>
                  Opp: {c.name}
                </option>
              ))}
              {RESOURCE_CATEGORIES.map((c) => (
                <option key={`res-${c}`} value={c}>
                  Resource: {c}
                </option>
              ))}
              {SKILL_CATEGORIES.filter((c) => c !== 'All Categories').map((c) => (
                <option key={`skl-${c}`} value={c}>
                  Skill: {c}
                </option>
              ))}
            </select>
          </div>

          {/* Date Filter */}
          <div>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as any)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700 focus:bg-white focus:outline-none"
            >
              <option value="all">All Dates</option>
              <option value="today">Submitted Today</option>
              <option value="week">Past 7 Days</option>
              <option value="month">Past 30 Days</option>
            </select>
          </div>
        </div>
      </div>

      {/* Submissions Table / Cards List (Requirements 5, 29, 30, 31) */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="py-20 text-center space-y-3">
            <div className="w-8 h-8 border-3 border-[#006B3F] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500 font-medium">Loading database submissions queue...</p>
          </div>
        ) : filteredSubmissions.length === 0 ? (
          <div className="py-20 text-center space-y-3">
            <Inbox className="w-12 h-12 text-slate-300 mx-auto" />
            <h3 className="text-sm font-bold text-slate-700">No submissions waiting for review</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              There are no submissions matching your active status and type filters. New community submissions will appear here in real time.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 font-bold">
                  <th className="py-3 px-4">Title & Item</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Submitter</th>
                  <th className="py-3 px-3">Submitted</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Review Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubmissions.map((sub) => {
                  return (
                    <tr key={`${sub.type}-${sub.id}`} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {sub.imageUrl && getSafeExternalUrl(sub.imageUrl) ? (
                            <img
                              src={getSafeExternalUrl(sub.imageUrl)!}
                              alt=""
                              loading="lazy"
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.visibility = 'hidden';
                              }}
                            />
                          ) : (
                            <div
                              className="w-10 h-10 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 text-slate-300"
                              title="No cover image uploaded"
                            >
                              <ImageIcon className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate" title={sub.title}>
                              {sub.title}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
                              {sub.providerName} • {sub.location || 'Ghana / Online'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {(() => {
                          const resTypeBadge =
                            sub.type === 'resource'
                              ? sub.source === 'community' && sub.originalContentSub
                                ? getResourceTypeMeta(parseResourceAdditionalInfo(sub.originalContentSub.additionalInfo).resourceType)
                                : sub.originalRes
                                ? getResourceTypeMeta(sub.originalRes.resourceType)
                                : null
                              : null;
                          return (
                            <div className="flex flex-col items-start gap-1">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                                  sub.type === 'opportunity'
                                    ? 'bg-emerald-50 text-[#006B3F] border border-emerald-200'
                                    : sub.type === 'resource'
                                    ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                    : sub.type === 'skill'
                                    ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                                }`}
                              >
                                {sub.type === 'opportunity' && <Compass className="w-3 h-3 text-[#006B3F]" />}
                                {sub.type === 'resource' && <BookOpen className="w-3 h-3 text-purple-600" />}
                                {sub.type === 'skill' && <Lightbulb className="w-3 h-3 text-sky-600" />}
                                {sub.type === 'partner' && <Building className="w-3 h-3 text-slate-500" />}
                                <span>{sub.type}</span>
                              </span>
                              {resTypeBadge && (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide ${
                                    resTypeBadge.isCourseLike
                                      ? 'bg-emerald-50 text-[#006B3F] border border-emerald-200/80'
                                      : 'bg-indigo-50 text-indigo-700 border border-indigo-200/80'
                                  }`}
                                >
                                  {resTypeBadge.shortLabel}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      <td className="py-3.5 px-3">
                        <span className="font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md text-[11px]">
                          {sub.category}
                        </span>
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="font-medium text-slate-800">{sub.submittedByName}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[130px]">
                          {sub.submittedByEmail}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-slate-500 text-[11px] whitespace-nowrap">
                        {new Date(sub.submittedAt).toLocaleDateString('en-GB')}
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="space-y-1">
                          {sub.status === 'pending' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              <Clock className="w-3 h-3 text-amber-600" />
                              Pending Review
                            </span>
                          )}
                          {sub.status === 'under_review' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                              <Clock className="w-3 h-3 text-indigo-600" />
                              Under Review
                            </span>
                          )}
                          {sub.status === 'approved' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#006B3F] border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-[#006B3F]" />
                              Published
                            </span>
                          )}
                          {sub.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
                              <XCircle className="w-3 h-3 text-rose-600" />
                              Rejected
                            </span>
                          )}
                          {sub.status === 'changes_requested' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                              <AlertCircle className="w-3 h-3 text-blue-600" />
                              Changes Requested
                            </span>
                          )}
                          {sub.status === 'resubmitted' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                              <RotateCcw className="w-3 h-3 text-teal-600" />
                              Updated &amp; Resubmitted
                            </span>
                          )}
                          {sub.source === 'community' &&
                            sub.originalContentSub?.resubmissionCount &&
                            sub.originalContentSub.resubmissionCount > 0 &&
                            sub.status !== 'resubmitted' && (
                              <div className="text-[10px] font-semibold text-teal-700">
                                Resubmitted ×{sub.originalContentSub.resubmissionCount}
                              </div>
                            )}
                          {sub.lastNotificationStatus && (
                            <div
                              className={`flex items-center gap-1 text-[10px] font-medium ${
                                sub.lastNotificationStatus === 'sent'
                                  ? 'text-emerald-700'
                                  : sub.lastNotificationStatus === 'failed'
                                  ? 'text-rose-600'
                                  : 'text-slate-500'
                              }`}
                              title={sub.lastNotificationError || `Last notification: ${sub.lastNotificationEvent || ''}`}
                            >
                              <Bell className="w-2.5 h-2.5" />
                              <span>
                                Notif:{' '}
                                {sub.lastNotificationStatus === 'sent'
                                  ? 'Sent'
                                  : sub.lastNotificationStatus === 'failed'
                                  ? 'Failed'
                                  : 'Skipped'}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => handleOpenReview(sub)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-[#006B3F] hover:text-white text-slate-700 text-xs font-bold transition-all cursor-pointer shadow-2xs"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Review</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* DETAILED SUBMISSION INSPECTION & REVIEW MODAL (Requirements 6, 7, 8, 10, 11, 12, 22, 24) */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-5 sm:p-6 flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#FCD116]">
                    {selectedItem.type.toUpperCase()} SUBMISSION REVIEW
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md ${
                      selectedItem.status === 'approved'
                        ? 'bg-emerald-800 text-emerald-200'
                        : selectedItem.status === 'rejected'
                        ? 'bg-rose-800 text-rose-200'
                        : 'bg-amber-800 text-amber-200'
                    }`}
                  >
                    {selectedItem.status}
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-bold truncate max-w-xl">
                  {selectedItem.title}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(!isEditing)}
                  className={`p-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isEditing ? 'bg-amber-500 text-slate-950 font-black' : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                  title="Edit details before approving"
                >
                  <Edit3 className="w-4 h-4" />
                  <span className="hidden sm:inline">{isEditing ? 'Viewing Edit Mode' : 'Edit Before Approval'}</span>
                </button>

                <button
                  onClick={() => setSelectedItem(null)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 max-h-[72vh] overflow-y-auto">
              {/* DUPLICATE WARNING CARD (Requirement 24) */}
              {duplicateMatches.length > 0 && (
                <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Potential Duplicate Warning ({duplicateMatches.length} existing record match)</span>
                  </div>
                  <p className="text-amber-800 text-[11px]">
                    Before approving, verify that this is not an accidental double submission of an existing published opportunity.
                  </p>
                  <div className="space-y-1.5 pt-1">
                    {duplicateMatches.map((m) => (
                      <div
                        key={m.existingItem.id}
                        className="p-2 bg-white/80 rounded-xl border border-amber-200 text-[11px] flex items-center justify-between"
                      >
                        <div>
                          <strong className="text-slate-900">{m.existingItem.title}</strong>
                          <div className="text-slate-500">
                            Confidence: <strong>{m.confidence}%</strong> • {m.reasons.join(', ')}
                          </div>
                        </div>
                        <a
                          href={`/opportunities/${m.existingItem.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#006B3F] font-bold hover:underline shrink-0"
                        >
                          View Existing
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Cover Image Preview / Missing Indicator */}
              {selectedItem.imageUrl && getSafeExternalUrl(selectedItem.imageUrl) ? (
                <div className="space-y-2">
                  <div className="relative w-full aspect-[16/9] sm:h-52 sm:aspect-auto rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center">
                    {previewImgError ? (
                      <div className="flex flex-col items-center justify-center text-center px-4 py-6 text-slate-500 space-y-1">
                        <ImageIcon className="w-7 h-7 text-slate-400" />
                        <p className="text-xs font-semibold text-slate-700">Cover image could not be loaded</p>
                        <p className="text-[11px] text-slate-500">The stored image URL may be inaccessible or removed.</p>
                      </div>
                    ) : (
                      <img
                        src={getSafeExternalUrl(selectedItem.imageUrl)!}
                        alt={selectedItem.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                        onError={() => setPreviewImgError(true)}
                      />
                    )}
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-950/75 backdrop-blur-xs text-white text-[10px] font-bold uppercase tracking-wider">
                      Cover Image
                    </span>
                  </div>
                  {(selectedItem.imageFileName || selectedItem.imageUploadedAt) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-1">
                      <span className="truncate">
                        {selectedItem.imageFileName ? (
                          <>File: <strong className="text-slate-700">{selectedItem.imageFileName}</strong></>
                        ) : (
                          'Uploaded cover image attached'
                        )}
                      </span>
                      {selectedItem.imageUploadedAt && (
                        <span>
                          Uploaded: {new Date(selectedItem.imageUploadedAt).toLocaleString('en-GB')}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : !selectedItem.pendingImageKey ? (
                <div className="flex items-center gap-2.5 p-3 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
                  <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    <strong className="text-slate-700">No cover image uploaded</strong> — this submission uses the default category placeholder on the public website.
                  </span>
                </div>
              ) : null}

              {/* Private Pending R2 Image Notice (never exposes a public URL to PENDING_MEDIA) */}
              {selectedItem.pendingImageKey && (() => {
                const pendingParts = extractPendingR2Parts(selectedItem.pendingImageKey);
                const isIdMismatch = Boolean(pendingParts && pendingParts.submissionId !== selectedItem.id);
                return (
                  <div
                    className={`flex items-start gap-2.5 p-3.5 border rounded-2xl text-xs ${
                      isIdMismatch
                        ? 'bg-rose-50/90 border-rose-200 text-rose-900'
                        : 'bg-amber-50/80 border-amber-200 text-amber-900'
                    }`}
                  >
                    <Lock className={`w-4 h-4 shrink-0 mt-0.5 ${isIdMismatch ? 'text-rose-700' : 'text-amber-700'}`} />
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-bold">
                        {isIdMismatch ? 'Pending Image ID Mismatch (Pre-Fix Upload)' : 'Private Pending Image Attached'}
                      </p>
                      <p className={`text-[11px] leading-relaxed ${isIdMismatch ? 'text-rose-800' : 'text-amber-800'}`}>
                        {isIdMismatch
                          ? `This submission's pending image was uploaded under a different ID (${pendingParts!.submissionId}) than this submission (${selectedItem.id}). Approval is blocked to enforce ownership. Ask the contributor to replace/re-upload the image via Request Corrections.`
                          : 'This submission includes an image held privately in Cloudflare R2 (pending bucket). It will remain private until approved, at which point it is promoted to public storage automatically.'}
                      </p>
                      {(selectedItem.imageFileName || selectedItem.imageUploadedAt) && (
                        <p className={`text-[11px] pt-1 ${isIdMismatch ? 'text-rose-900/80' : 'text-amber-900/80'}`}>
                          {selectedItem.imageFileName ? (
                            <>File: <strong>{selectedItem.imageFileName}</strong></>
                          ) : null}
                          {selectedItem.imageFileName && selectedItem.imageUploadedAt ? ' • ' : ''}
                          {selectedItem.imageUploadedAt
                            ? `Uploaded: ${new Date(selectedItem.imageUploadedAt).toLocaleString('en-GB')}`
                            : ''}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Manual Acknowledgement Badge for Community Submissions */}
              {selectedItem.source === 'community' && selectedItem.manualVersion && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldCheck className="w-4 h-4 text-[#006B3F] shrink-0" />
                    <span>Submission Manual v{selectedItem.manualVersion} Acknowledged</span>
                  </div>
                  {selectedItem.acknowledgedAt && (
                    <span className="text-[11px] text-emerald-800">
                      Agreed on {new Date(selectedItem.acknowledgedAt).toLocaleString('en-GB')}
                    </span>
                  )}
                </div>
              )}

              {/* Resubmission Banner & Comparison Tabs for Community Submissions */}
              {selectedItem.source === 'community' &&
                selectedItem.originalContentSub &&
                (() => {
                  const cs = selectedItem.originalContentSub!;
                  const hasResubmissionInfo =
                    cs.status === 'resubmitted' ||
                    Boolean(cs.resubmittedAt) ||
                    (cs.resubmissionCount ?? 0) > 0 ||
                    Boolean(cs.originalData) ||
                    Boolean(cs.previousSubmissionData) ||
                    (cs.submissionHistory && cs.submissionHistory.length > 0);
                  if (!hasResubmissionInfo) return null;

                  const diffs = computeSubmissionFieldChanges(
                    cs.previousSubmissionData || cs.originalData,
                    cs,
                    cs.contentType
                  );

                  return (
                    <div className="space-y-3">
                      {(cs.status === 'resubmitted' || cs.resubmittedAt || (cs.correctionRequestCount ?? 0) > 0) && (
                        <div className="p-4 rounded-2xl bg-teal-50/80 border border-teal-200 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-extrabold text-teal-900">
                              <RotateCcw className="w-4 h-4 text-teal-700" />
                              <span>
                                {cs.status === 'resubmitted'
                                  ? 'Updated & Resubmitted — Ready for Review'
                                  : 'Correction & Resubmission Activity'}
                              </span>
                            </span>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-teal-800">
                              {cs.resubmissionCount ? (
                                <span className="px-2 py-0.5 rounded-full bg-white border border-teal-200">
                                  Resubmitted: {cs.resubmissionCount}×
                                </span>
                              ) : null}
                              {cs.correctionRequestCount ? (
                                <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-blue-800">
                                  Corrections Requested: {cs.correctionRequestCount}×
                                </span>
                              ) : null}
                            </div>
                          </div>
                          {cs.resubmittedAt && (
                            <p className="text-[11px] text-teal-800">
                              Latest resubmission: <strong>{new Date(cs.resubmittedAt).toLocaleString('en-GB')}</strong>
                            </p>
                          )}
                          {(cs.correctionInstructions || cs.adminNotes) && (
                            <div className="p-2.5 rounded-xl bg-white/80 border border-teal-200/80 text-[11px] text-slate-800">
                              <span className="font-bold text-slate-900">Previous correction instructions: </span>
                              <span className="whitespace-pre-line">{cs.correctionInstructions || cs.adminNotes}</span>
                            </div>
                          )}
                        </div>
                      )}

                      {!isEditing && (
                        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
                          <button
                            type="button"
                            onClick={() => setReviewTab('latest')}
                            className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                              reviewTab === 'latest' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Latest Version
                          </button>
                          {(cs.previousSubmissionData || cs.originalData) && (
                            <button
                              type="button"
                              onClick={() => setReviewTab('compare')}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                                reviewTab === 'compare' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              <GitCompare className="w-3.5 h-3.5 text-teal-600" />
                              <span>Comparison ({diffs.length} changed)</span>
                            </button>
                          )}
                          {cs.originalData && (
                            <button
                              type="button"
                              onClick={() => setReviewTab('original')}
                              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                                reviewTab === 'original' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Original Submission
                            </button>
                          )}
                          {cs.submissionHistory && cs.submissionHistory.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setReviewTab('history')}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                                reviewTab === 'history' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              <History className="w-3.5 h-3.5 text-slate-500" />
                              <span>History ({cs.submissionHistory.length})</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

              {/* IN-MODAL EDITING FORM (Requirement 22) */}
              {isEditing ? (
                <div className="p-5 bg-amber-50/50 rounded-2xl border border-amber-200 space-y-4 text-xs">
                  <div className="flex items-center justify-between border-b border-amber-200 pb-2">
                    <span className="font-bold text-amber-900">Editorial Correction Mode</span>
                    <span className="text-[11px] text-amber-700">Correct spelling, category, or links before publishing</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="font-bold text-slate-800">
                        {selectedItem.type === 'skill' ? 'Skill Name' : 'Title'}
                      </label>
                      <input
                        type="text"
                        value={editFormData.title || ''}
                        onChange={(e) => setEditFormData({ ...editFormData, title: e.target.value })}
                        className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                      />
                    </div>

                    {selectedItem.source === 'community' && selectedItem.type === 'opportunity' && (() => {
                      const editSchema = getOpportunityCategorySchema(editFormData.category || selectedItem.category);
                      const extraMap = (editFormData.oppExtras || {}) as Partial<Record<ExtraOpportunityFieldKey, string>>;
                      const updateExtra = (k: ExtraOpportunityFieldKey, v: string) =>
                        setEditFormData((prev: any) => ({
                          ...prev,
                          oppExtras: { ...(prev.oppExtras || {}), [k]: v }
                        }));
                      return (
                        <>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">
                              {getOpportunityBaseFieldLabel(editFormData.category, 'organizationName')}
                            </label>
                            <input
                              type="text"
                              value={editFormData.organizationName || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, organizationName: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Category</label>
                            <select
                              value={editFormData.category || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, category: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            >
                              {OPPORTUNITY_CATEGORIES.map((c) => (
                                <option key={c.id} value={c.name}>{c.name}</option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">
                              {getOpportunityBaseFieldLabel(editFormData.category, 'location')}
                            </label>
                            <input
                              type="text"
                              value={editFormData.location || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, location: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Deadline</label>
                            <input
                              type="text"
                              value={editFormData.deadline || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, deadline: e.target.value })}
                              placeholder="YYYY-MM-DD or Rolling"
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Funding Type</label>
                            <input
                              type="text"
                              value={editFormData.fundingType || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, fundingType: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Funding Amount</label>
                            <input
                              type="text"
                              value={editFormData.fundingAmount || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, fundingAmount: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">
                              {getOpportunityBaseFieldLabel(editFormData.category, 'applicationUrl')}
                            </label>
                            <input
                              type="url"
                              value={editFormData.applicationUrl || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, applicationUrl: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Source / Verification URL</label>
                            <input
                              type="url"
                              value={editFormData.sourceUrl || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, sourceUrl: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="sm:col-span-2 space-y-1">
                            <label className="font-bold text-slate-800">Contact Information</label>
                            <input
                              type="text"
                              value={editFormData.contactInfo || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, contactInfo: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="sm:col-span-2 space-y-1">
                            <label className="font-bold text-slate-800">
                              {getOpportunityBaseFieldLabel(editFormData.category, 'eligibilityRequirements')}
                            </label>
                            <textarea
                              rows={2}
                              value={editFormData.eligibilityRequirements || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, eligibilityRequirements: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          {editSchema && editSchema.fields
                            .filter((f) => f.storage === 'extra')
                            .map((f) => {
                              const k = f.key as ExtraOpportunityFieldKey;
                              return (
                                <div key={k} className={f.colSpan === 2 ? 'sm:col-span-2 space-y-1' : 'space-y-1'}>
                                  <label className="font-bold text-slate-800">{f.label}</label>
                                  {f.type === 'textarea' ? (
                                    <textarea
                                      rows={2}
                                      value={extraMap[k] || ''}
                                      onChange={(e) => updateExtra(k, e.target.value)}
                                      placeholder={f.placeholder}
                                      className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                                    />
                                  ) : f.type === 'select' ? (
                                    <select
                                      value={extraMap[k] || ''}
                                      onChange={(e) => updateExtra(k, e.target.value)}
                                      className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                                    >
                                      <option value="">Not specified</option>
                                      {(f.options || []).map((opt) => (
                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      type={f.type}
                                      value={extraMap[k] || ''}
                                      onChange={(e) => updateExtra(k, e.target.value)}
                                      placeholder={f.placeholder}
                                      className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                                    />
                                  )}
                                </div>
                              );
                            })}
                          <div className="sm:col-span-2 space-y-1">
                            <label className="font-bold text-slate-800">Additional Notes</label>
                            <textarea
                              rows={2}
                              value={editFormData.oppNotes || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, oppNotes: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                        </>
                      );
                    })()}

                    {selectedItem.source === 'community' && selectedItem.type === 'resource' && (() => {
                      const activeResType = (editFormData.resType || 'other_material') as SubmissionResourceType;
                      const resSchema = RESOURCE_TYPE_SCHEMAS[activeResType];
                      const resExtras = (editFormData.resExtras || {}) as Partial<Record<ExtraResourceFieldKey, string>>;
                      const setResExtra = (key: ExtraResourceFieldKey, val: string) =>
                        setEditFormData({
                          ...editFormData,
                          resExtras: { ...resExtras, [key]: val }
                        });
                      return (
                        <>
                          <div className="sm:col-span-2 space-y-1">
                            <label className="font-bold text-slate-800">Resource Type</label>
                            <select
                              value={activeResType}
                              onChange={(e) => setEditFormData({ ...editFormData, resType: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            >
                              {SUBMISSION_RESOURCE_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Category / Subject</label>
                            <select
                              value={editFormData.category || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, category: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            >
                              {RESOURCE_CATEGORIES.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Author / Provider / Source</label>
                            <input
                              type="text"
                              value={editFormData.originalSource || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, originalSource: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Intended Audience</label>
                            <input
                              type="text"
                              value={editFormData.intendedAudience || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, intendedAudience: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Subject / Topic</label>
                            <input
                              type="text"
                              value={editFormData.subjectOrTopic || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, subjectOrTopic: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          <div className="sm:col-span-2 space-y-1">
                            <label className="font-bold text-slate-800">Access / Enrolment URL</label>
                            <input
                              type="url"
                              value={editFormData.accessUrl || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, accessUrl: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                          {resSchema.fields
                            .filter((f) => f.storage === 'extra')
                            .map((f) => {
                              const k = f.key as ExtraResourceFieldKey;
                              return (
                                <div key={k} className={f.colSpan === 2 ? 'sm:col-span-2 space-y-1' : 'space-y-1'}>
                                  <label className="font-bold text-slate-800">{f.label}</label>
                                  {f.type === 'select' ? (
                                    <select
                                      value={resExtras[k] || ''}
                                      onChange={(e) => setResExtra(k, e.target.value)}
                                      className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                                    >
                                      <option value="">Not specified</option>
                                      {(f.options || []).map((opt) => (
                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      type={f.type === 'date' ? 'date' : f.type === 'url' ? 'url' : 'text'}
                                      value={resExtras[k] || ''}
                                      onChange={(e) => setResExtra(k, e.target.value)}
                                      placeholder={f.placeholder}
                                      className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                                    />
                                  )}
                                </div>
                              );
                            })}
                          <div className="sm:col-span-2 space-y-1">
                            <label className="font-bold text-slate-800">Additional Notes</label>
                            <textarea
                              rows={2}
                              value={editFormData.resNotes || ''}
                              onChange={(e) => setEditFormData({ ...editFormData, resNotes: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                        </>
                      );
                    })()}

                    {selectedItem.source === 'community' && selectedItem.type === 'skill' && (
                      <>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-800">Skill Category</label>
                          <select
                            value={editFormData.category || ''}
                            onChange={(e) => setEditFormData({ ...editFormData, category: e.target.value })}
                            className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                          >
                            {SKILL_CATEGORIES.filter((c) => c !== 'All Categories').map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-800">Recommended Level</label>
                          <select
                            value={editFormData.learningLevel || 'beginner'}
                            onChange={(e) => setEditFormData({ ...editFormData, learningLevel: e.target.value })}
                            className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                          >
                            <option value="beginner">Beginner</option>
                            <option value="intermediate">Intermediate</option>
                            <option value="advanced">Advanced</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2 space-y-1">
                          <label className="font-bold text-slate-800">What Users Can Learn or Achieve</label>
                          <textarea
                            rows={2}
                            value={editFormData.learningOutcomes || ''}
                            onChange={(e) => setEditFormData({ ...editFormData, learningOutcomes: e.target.value })}
                            className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                          />
                        </div>
                      </>
                    )}

                    {selectedItem.source === 'legacy' && (
                      <>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-800">Provider / Organization</label>
                          <input
                            type="text"
                            value={editFormData.organizationName || editFormData.providerName || ''}
                            onChange={(e) => setEditFormData({ ...editFormData, organizationName: e.target.value, providerName: e.target.value })}
                            className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-800">Category</label>
                          <input
                            type="text"
                            value={editFormData.category || ''}
                            onChange={(e) => setEditFormData({ ...editFormData, category: e.target.value })}
                            className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                          />
                        </div>
                        <div className="sm:col-span-2 space-y-1">
                          <label className="font-bold text-slate-800">Application / Registration Link</label>
                          <input
                            type="url"
                            value={editFormData.applicationUrl || editFormData.enrollmentUrl || ''}
                            onChange={(e) => setEditFormData({ ...editFormData, applicationUrl: e.target.value, enrollmentUrl: e.target.value })}
                            className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                          />
                        </div>
                        {editFormData.deadline !== undefined && (
                          <div className="space-y-1">
                            <label className="font-bold text-slate-800">Deadline</label>
                            <input
                              type="date"
                              value={editFormData.deadline ? editFormData.deadline.split('T')[0] : ''}
                              onChange={(e) => setEditFormData({ ...editFormData, deadline: e.target.value })}
                              className="w-full p-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900"
                            />
                          </div>
                        )}
                      </>
                    )}

                    <div className="sm:col-span-2 space-y-1">
                      <label className="font-bold text-slate-800">Description</label>
                      <textarea
                        rows={3}
                        value={editFormData.description || ''}
                        onChange={(e) => setEditFormData({ ...editFormData, description: e.target.value })}
                        className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 leading-relaxed"
                      />
                    </div>
                  </div>

                  {selectedItem.source === 'community' && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={handleSaveCommunityEdits}
                        className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                      >
                        {isProcessing ? 'Saving...' : 'Save Edits'}
                      </button>
                    </div>
                  )}
                </div>
              ) : selectedItem.source === 'community' &&
                selectedItem.originalContentSub &&
                reviewTab === 'compare' ? (
                /* SIDE-BY-SIDE COMPARISON VIEW */
                (() => {
                  const cs = selectedItem.originalContentSub!;
                  const baseline = cs.previousSubmissionData || cs.originalData;
                  const changes = computeSubmissionFieldChanges(baseline, cs, cs.contentType);
                  const fields = EDITABLE_SUBMISSION_FIELDS_BY_TYPE[cs.contentType] || [];
                  const changedSet = new Set(changes.map((c) => c.field));
                  return (
                    <div className="space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-bold text-slate-900">
                          Previous vs Updated Submission ({changes.length} field{changes.length === 1 ? '' : 's'} changed)
                        </h4>
                        <span className="text-[11px] text-slate-500">
                          {cs.previousSubmissionData ? 'Comparing against prior version' : 'Comparing against original submission'}
                        </span>
                      </div>
                      <div className="overflow-x-auto rounded-2xl border border-slate-200">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600 font-bold">
                              <th className="py-2.5 px-3 w-1/5">Field</th>
                              <th className="py-2.5 px-3 w-2/5">Previous</th>
                              <th className="py-2.5 px-3 w-2/5">Updated</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {fields.map((meta) => {
                              const prevVal = String((baseline as any)?.[meta.key] ?? '').trim();
                              const nextVal = String((cs as any)?.[meta.key] ?? '').trim();
                              if (!prevVal && !nextVal) return null;
                              const isChanged = changedSet.has(meta.key);
                              return (
                                <tr key={meta.key} className={isChanged ? 'bg-amber-50/70' : 'bg-white'}>
                                  <td className="py-2.5 px-3 align-top font-bold text-slate-800">
                                    <div>{meta.label}</div>
                                    {isChanged && (
                                      <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[10px] font-bold">
                                        Changed
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 align-top text-slate-600 whitespace-pre-line break-words">
                                    {meta.key === 'imageUrl' && prevVal && getSafeExternalUrl(prevVal) ? (
                                      <img
                                        src={getSafeExternalUrl(prevVal)!}
                                        alt="Previous cover"
                                        loading="lazy"
                                        className="w-28 h-16 rounded-lg object-cover border border-slate-200 bg-slate-100"
                                      />
                                    ) : (
                                      prevVal || <span className="italic text-slate-400">(none)</span>
                                    )}
                                  </td>
                                  <td className={`py-2.5 px-3 align-top whitespace-pre-line break-words ${isChanged ? 'text-emerald-900 font-semibold' : 'text-slate-700'}`}>
                                    {meta.key === 'imageUrl' && nextVal && getSafeExternalUrl(nextVal) ? (
                                      <img
                                        src={getSafeExternalUrl(nextVal)!}
                                        alt="Updated cover"
                                        loading="lazy"
                                        className="w-28 h-16 rounded-lg object-cover border border-emerald-200 bg-slate-100"
                                      />
                                    ) : (
                                      nextVal || <span className="italic text-slate-400">(none)</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()
              ) : selectedItem.source === 'community' &&
                selectedItem.originalContentSub &&
                reviewTab === 'original' &&
                selectedItem.originalContentSub.originalData ? (
                /* ORIGINAL SUBMISSION SNAPSHOT */
                (() => {
                  const cs = selectedItem.originalContentSub!;
                  const orig = cs.originalData!;
                  const fields = EDITABLE_SUBMISSION_FIELDS_BY_TYPE[cs.contentType] || [];
                  return (
                    <div className="space-y-3 text-xs">
                      <h4 className="font-bold text-slate-900">Original Submission Snapshot</h4>
                      <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 bg-slate-50/60 overflow-hidden">
                        {fields.map((meta) => {
                          const val = String((orig as any)[meta.key] ?? '').trim();
                          if (!val) return null;
                          return (
                            <div key={meta.key} className="p-3 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-3">
                              <span className="font-bold text-slate-700">{meta.label}</span>
                              {meta.key === 'imageUrl' && getSafeExternalUrl(val) ? (
                                <div className="sm:col-span-2">
                                  <img
                                    src={getSafeExternalUrl(val)!}
                                    alt="Original cover"
                                    loading="lazy"
                                    className="w-36 h-20 rounded-lg object-cover border border-slate-200 bg-slate-100"
                                  />
                                </div>
                              ) : (
                                <span className="sm:col-span-2 text-slate-700 whitespace-pre-line break-words">{val}</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()
              ) : selectedItem.source === 'community' &&
                selectedItem.originalContentSub &&
                reviewTab === 'history' ? (
                /* CHRONOLOGICAL HISTORY */
                <div className="space-y-3 text-xs">
                  <h4 className="font-bold text-slate-900">Submission History</h4>
                  <div className="space-y-2.5">
                    {(selectedItem.originalContentSub.submissionHistory || []).map((entry, idx) => (
                      <div
                        key={`${entry.event}-${entry.timestamp}-${idx}`}
                        className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 capitalize">
                            {entry.event.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {new Date(entry.timestamp).toLocaleString('en-GB')}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {entry.actor ? (
                            <>Actor: <strong className="capitalize">{entry.actor}</strong></>
                          ) : null}
                          {entry.note ? `${entry.actor ? ' • ' : ''}${entry.note}` : ''}
                        </div>
                        {entry.changedFields && entry.changedFields.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {entry.changedFields.map((fk: string) => (
                              <span
                                key={fk}
                                className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-200 text-[10px] font-bold text-amber-900"
                              >
                                {getFieldLabel(selectedItem.originalContentSub!.contentType, fk)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                /* READ-ONLY COMPLETE SUBMISSION VIEW (Requirements 6 & 7) */
                <div className="space-y-5">
                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                    <div>
                      <span className="text-slate-400 block text-[10px] font-semibold uppercase">Type</span>
                      <span className="font-bold text-slate-800 capitalize">{selectedItem.type}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] font-semibold uppercase">Category</span>
                      <span className="font-bold text-slate-800">{selectedItem.category}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] font-semibold uppercase">Provider</span>
                      <span className="font-bold text-slate-800 truncate block">{selectedItem.providerName}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] font-semibold uppercase">Location</span>
                      <span className="font-bold text-[#006B3F] truncate block">
                        {selectedItem.location || 'Ghana'}
                      </span>
                    </div>
                  </div>

                  {/* Opportunity Specific Fields */}
                  {selectedItem.originalOpp && (
                    <div className="space-y-4">
                      {/* Grid 1: Academic & Geographic Scope */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                        <div>
                          <span className="text-slate-400 block text-[10px] font-semibold uppercase">Destination Country</span>
                          <span className="font-bold text-slate-800">{selectedItem.originalOpp.country || 'Ghana'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] font-semibold uppercase">Region in Ghana</span>
                          <span className="font-bold text-slate-800">{selectedItem.originalOpp.region || 'Nationwide'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] font-semibold uppercase">Study / Career Level</span>
                          <span className="font-bold text-slate-800">{selectedItem.originalOpp.educationLevel || selectedItem.originalOpp.studyLevel || 'All Levels'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] font-semibold uppercase">Field of Study</span>
                          <span className="font-bold text-slate-800 truncate block">{selectedItem.originalOpp.fieldOfStudy || 'All Disciplines'}</span>
                        </div>
                      </div>

                      {/* Grid 2: Funding & Key Dates */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                        <div>
                          <span className="text-slate-400 block text-[10px] font-semibold uppercase">Funding Type</span>
                          <span className="font-bold text-[#006B3F]">{selectedItem.originalOpp.fundingType || 'N/A'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] font-semibold uppercase">Tuition Coverage</span>
                          <span className="font-bold text-slate-800 truncate block">{selectedItem.originalOpp.tuition || 'Included / Covered'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] font-semibold uppercase">Living Stipend</span>
                          <span className="font-bold text-slate-800 truncate block">{selectedItem.originalOpp.stipend || 'Provided'}</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px] font-semibold uppercase">Application Deadline</span>
                          <span className="font-bold text-slate-900">
                            {selectedItem.originalOpp.deadline
                              ? new Date(selectedItem.originalOpp.deadline).toLocaleDateString('en-GB')
                              : 'Open / Rolling'}
                          </span>
                        </div>
                      </div>

                      {/* Eligibility & Nationality */}
                      {(selectedItem.originalOpp.nationality || selectedItem.originalOpp.accommodation) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                          {selectedItem.originalOpp.nationality && (
                            <div>
                              <span className="text-slate-400 block text-[10px] font-semibold uppercase">Target Nationality / Citizenship</span>
                              <span className="font-semibold text-slate-800">{selectedItem.originalOpp.nationality}</span>
                            </div>
                          )}
                          {selectedItem.originalOpp.accommodation && (
                            <div>
                              <span className="text-slate-400 block text-[10px] font-semibold uppercase">Housing / Accommodation</span>
                              <span className="font-semibold text-slate-800">{selectedItem.originalOpp.accommodation}</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Requirements List */}
                      {selectedItem.originalOpp.requirements && selectedItem.originalOpp.requirements.length > 0 && (
                        <div className="space-y-1.5 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                          <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">
                            Eligibility & Application Requirements ({selectedItem.originalOpp.requirements.length})
                          </span>
                          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                            {selectedItem.originalOpp.requirements.map((req, idx) => (
                              <li key={idx}>{req}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Benefits & Coverage */}
                      {selectedItem.originalOpp.benefits && selectedItem.originalOpp.benefits.length > 0 && (
                        <div className="space-y-1.5 bg-emerald-50/60 p-4 rounded-2xl border border-emerald-200/70">
                          <span className="text-emerald-900 block text-[10px] font-bold uppercase tracking-wider">
                            Scholarship / Program Benefits ({selectedItem.originalOpp.benefits.length})
                          </span>
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {selectedItem.originalOpp.benefits.map((b, idx) => (
                              <span key={idx} className="px-2.5 py-1 bg-white border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-900">
                                ✓ {b}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Application Instructions */}
                      {selectedItem.originalOpp.applicationInstructions && (
                        <div className="space-y-1.5 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                          <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">
                            Application Instructions
                          </span>
                          <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                            {selectedItem.originalOpp.applicationInstructions}
                          </p>
                        </div>
                      )}

                      {/* Source URL if different from application URL */}
                      {selectedItem.originalOpp.sourceUrl && selectedItem.originalOpp.sourceUrl !== selectedItem.applicationUrl && (
                        <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-2xl border border-slate-200 text-xs">
                          <div className="truncate pr-3 text-slate-700">
                            <span className="font-bold mr-1">Official Source Website:</span> {selectedItem.originalOpp.sourceUrl}
                          </div>
                          <a
                            href={selectedItem.originalOpp.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold hover:bg-slate-100 transition-colors shrink-0"
                          >
                            <span>Visit Source</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Resource Specific Fields */}
                  {selectedItem.originalRes && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                      <div>
                        <span className="text-slate-400 block text-[10px] font-semibold uppercase">Level</span>
                        <span className="font-bold text-slate-800">{selectedItem.originalRes.level || 'All Levels'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-semibold uppercase">Format</span>
                        <span className="font-bold text-slate-800">{selectedItem.originalRes.format}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-semibold uppercase">Pricing</span>
                        <span className="font-bold text-[#006B3F]">
                          {selectedItem.originalRes.isFree ? '100% Free' : `${selectedItem.originalRes.cost} ${selectedItem.originalRes.currency}`}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] font-semibold uppercase">Certificate</span>
                        <span className="font-bold text-slate-800">
                          {selectedItem.originalRes.hasCertificate ? 'Yes (Included)' : 'No'}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Community Content Submission Details */}
                  {selectedItem.originalContentSub && (
                    <div className="space-y-4 text-xs">
                      {selectedItem.originalContentSub.contentType === 'opportunity' && (() => {
                        const cs = selectedItem.originalContentSub!;
                        const groups = getOpportunitySubmissionDisplayGroups(cs);
                        return (
                          <div className="space-y-3">
                            {groups.map((group) => (
                              <div
                                key={group.sectionId}
                                className="space-y-2.5 bg-slate-50 p-4 rounded-2xl border border-slate-200/80"
                              >
                                <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">
                                  {group.title}
                                </span>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  {group.rows.map((row) => {
                                    const isLong =
                                      row.value.length > 90 ||
                                      row.value.includes('\n') ||
                                      row.key === 'eligibilityRequirements' ||
                                      row.key === 'responsibilities' ||
                                      row.key === 'supportedActivities' ||
                                      row.key === 'documentsRequired' ||
                                      row.key === 'applicationInstructions' ||
                                      row.key === 'notes';
                                    return (
                                      <div
                                        key={row.key}
                                        className={isLong ? 'sm:col-span-2' : ''}
                                      >
                                        <span className="text-slate-400 block text-[10px] font-semibold uppercase">
                                          {row.label}
                                        </span>
                                        <span className="font-semibold text-slate-800 whitespace-pre-line break-words block mt-0.5">
                                          {row.value}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                            {getSafeExternalUrl(cs.sourceUrl) && (
                              <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-2xl border border-slate-200">
                                <div className="truncate pr-3 text-slate-700">
                                  <span className="font-bold mr-1">Verification Source:</span> {cs.sourceUrl}
                                </div>
                                <a
                                  href={getSafeExternalUrl(cs.sourceUrl)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold hover:bg-slate-100 shrink-0"
                                >
                                  <span>Visit Source</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {selectedItem.originalContentSub.contentType === 'resource' && (() => {
                        const cs = selectedItem.originalContentSub;
                        const parsed = parseResourceAdditionalInfo(cs.additionalInfo);
                        const meta = getResourceTypeMeta(parsed.resourceType);
                        const groups = getResourceSubmissionDisplayGroups(cs);
                        return (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3 rounded-2xl border border-slate-200/80">
                              <div className="flex items-center gap-2">
                                <span className="text-slate-400 text-[10px] font-semibold uppercase">Resource Type</span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase ${
                                    meta.isCourseLike
                                      ? 'bg-emerald-50 text-[#006B3F] border border-emerald-200'
                                      : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                  }`}
                                >
                                  {meta.label}
                                </span>
                              </div>
                              <span className="text-[11px] font-semibold text-slate-600">
                                {cs.category}
                              </span>
                            </div>

                            {groups.map((group) => (
                              <div key={group.sectionId} className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-2.5">
                                <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">
                                  {group.title}
                                </span>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  {group.rows.map((row) => (
                                    <div key={row.key}>
                                      <span className="text-slate-400 block text-[10px] font-semibold uppercase">{row.label}</span>
                                      {row.key === 'sourceUrl' && getSafeExternalUrl(row.value) ? (
                                        <a
                                          href={getSafeExternalUrl(row.value)!}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="font-bold text-emerald-700 hover:underline inline-flex items-center gap-1 break-all"
                                        >
                                          <span>{row.value}</span>
                                          <ExternalLink className="w-3 h-3 shrink-0" />
                                        </a>
                                      ) : (
                                        <span className="font-bold text-slate-800 whitespace-pre-line">{row.value}</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}

                      {selectedItem.originalContentSub.contentType === 'skill' && (
                        <div className="space-y-3">
                          <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                            <div>
                              <span className="text-slate-400 block text-[10px] font-semibold uppercase">Recommended Level</span>
                              <span className="font-bold text-slate-800 capitalize">{selectedItem.originalContentSub.learningLevel || 'beginner'}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block text-[10px] font-semibold uppercase">Skill Category</span>
                              <span className="font-bold text-slate-800">{selectedItem.originalContentSub.category}</span>
                            </div>
                          </div>
                          {selectedItem.originalContentSub.learningOutcomes && (
                            <div className="space-y-1.5 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                              <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">What Users Can Learn or Achieve</span>
                              <p className="text-slate-700 leading-relaxed whitespace-pre-line">{selectedItem.originalContentSub.learningOutcomes}</p>
                            </div>
                          )}
                          {selectedItem.originalContentSub.relatedLearningResources && (
                            <div className="space-y-1.5 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                              <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">Related Learning Resources</span>
                              <p className="text-slate-700 leading-relaxed whitespace-pre-line">{selectedItem.originalContentSub.relatedLearningResources}</p>
                            </div>
                          )}
                        </div>
                      )}

                      {selectedItem.originalContentSub.contentType === 'skill' &&
                        selectedItem.originalContentSub.additionalInfo && (
                          <div className="space-y-1.5 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                            <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">Additional Information</span>
                            <p className="text-slate-700 leading-relaxed whitespace-pre-line">{selectedItem.originalContentSub.additionalInfo}</p>
                          </div>
                        )}
                    </div>
                  )}

                  {/* Description Box */}
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Submitted Description
                    </h4>
                    <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-4 rounded-2xl border border-slate-200 whitespace-pre-line">
                      {selectedItem.originalContentSub?.description ||
                        selectedItem.originalOpp?.description ||
                        selectedItem.originalRes?.description ||
                        'No description provided.'}
                    </p>
                  </div>

                  {/* Application / Access Link with Test Button */}
                  {getSafeExternalUrl(selectedItem.applicationUrl) && (
                    <div className="flex items-center justify-between p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs">
                      <div className="truncate pr-3 text-emerald-950">
                        <span className="font-bold mr-1">Link:</span> {selectedItem.applicationUrl}
                      </div>
                      <a
                        href={getSafeExternalUrl(selectedItem.applicationUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#006B3F] text-white font-bold hover:bg-[#005530] transition-colors shrink-0"
                      >
                        <span>Test Link</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              )}

              {/* Submitter & Audit Info (Requirement 17: Traceability) */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
                <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#006B3F]" />
                  <span>Submitter & Audit Trail</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600">
                  <div>Name: <strong className="text-slate-800">{selectedItem.submittedByName}</strong></div>
                  <div>Email: <strong className="text-slate-800">{selectedItem.submittedByEmail}</strong></div>
                  <div>Submitted Date: <span className="text-slate-600">{new Date(selectedItem.submittedAt).toLocaleString('en-GB')}</span></div>
                  <div>Database ID: <span className="text-slate-500">{selectedItem.id}</span></div>
                </div>

                {selectedItem.lastNotificationStatus && (
                  <div
                    className={`mt-2 p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                      selectedItem.lastNotificationStatus === 'sent'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : selectedItem.lastNotificationStatus === 'failed'
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                  >
                    <Bell className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-bold">
                        Last Contributor Notification:{' '}
                        <span className="capitalize">{selectedItem.lastNotificationStatus}</span>
                        {selectedItem.lastNotificationEvent ? ` (${selectedItem.lastNotificationEvent.replace('_', ' ')})` : ''}
                      </p>
                      {selectedItem.lastNotificationAt && (
                        <p className="opacity-80">
                          {new Date(selectedItem.lastNotificationAt).toLocaleString('en-GB')}
                        </p>
                      )}
                      {selectedItem.lastNotificationError && (
                        <p className="opacity-90">{selectedItem.lastNotificationError}</p>
                      )}
                    </div>
                  </div>
                )}

                {selectedItem.rejectionReason && (
                  <div className="mt-2 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px]">
                    <strong>Recorded Rejection Reason:</strong> {selectedItem.rejectionReason}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Actions & Confirmation Bars */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                disabled={isProcessing}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Close
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {selectedItem.source === 'community' &&
                  !selectedItem.publishedEntityId &&
                  selectedItem.status !== 'under_review' && (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={handleMarkUnderReview}
                      className="px-4 py-2 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-indigo-800 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <Clock className="w-4 h-4 text-indigo-600" />
                      <span>Mark Under Review</span>
                    </button>
                  )}

                {selectedItem.source === 'community' && !selectedItem.publishedEntityId && (
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => {
                      setModalError(null);
                      setShowChangesConfirm(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-800 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <MessageSquarePlus className="w-4 h-4 text-blue-600" />
                    <span>Request Corrections</span>
                  </button>
                )}

                {/* Reject Button Trigger */}
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => {
                    setModalError(null);
                    setShowRejectConfirm(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-800 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <XCircle className="w-4 h-4 text-rose-600" />
                  <span>Reject Submission</span>
                </button>

                {/* Approve & Publish Button Trigger */}
                <button
                  type="button"
                  disabled={isProcessing || Boolean(selectedItem.publishedEntityId)}
                  onClick={() => {
                    setModalError(null);
                    setShowApproveConfirm(true);
                  }}
                  className="px-6 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] disabled:opacity-50 text-white text-xs font-bold transition-all shadow-md cursor-pointer flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#FCD116]" />
                  <span>{selectedItem.publishedEntityId ? 'Already Published' : 'Approve & Publish'}</span>
                </button>
              </div>
            </div>

            {/* REQUEST CORRECTIONS DIALOG (Community Submissions) */}
            {showChangesConfirm && (
              <div className="absolute inset-0 z-60 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4">
                <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center mx-auto">
                    <MessageSquarePlus className="w-6 h-6" />
                  </div>
                  <div className="text-center space-y-1">
                    <h4 className="text-base font-bold text-slate-900">Request Corrections</h4>
                    <p className="text-xs text-slate-600">
                      Record what needs updating before <strong>"{selectedItem.title}"</strong> can be approved.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700 block">
                      Correction Instructions <span className="text-rose-600">*</span>
                    </label>
                    <textarea
                      rows={3}
                      value={adminNotesInput}
                      onChange={(e) => setAdminNotesInput(e.target.value)}
                      placeholder="e.g. Please provide an active official verification URL and clarify eligibility criteria."
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                  {selectedItem.source === 'community' && selectedItem.type !== 'partner' && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-slate-700 block">
                        Highlight Fields Needing Attention <span className="font-normal text-slate-400">(optional)</span>
                      </span>
                      <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        {(EDITABLE_SUBMISSION_FIELDS_BY_TYPE[selectedItem.type] || []).map((f) => {
                          const checked = selectedCorrectionFields.includes(f.key);
                          return (
                            <label
                              key={f.key}
                              className={`flex items-center gap-2 text-[11px] px-2 py-1 rounded-lg cursor-pointer transition ${
                                checked ? 'bg-amber-100 text-amber-900 font-bold' : 'text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedCorrectionFields((prev) =>
                                      prev.includes(f.key) ? prev : [...prev, f.key]
                                    );
                                  } else {
                                    setSelectedCorrectionFields((prev) => prev.filter((k) => k !== f.key));
                                  }
                                }}
                                className="rounded border-slate-300 text-[#006B3F] focus:ring-[#006B3F]"
                              />
                              <span className="truncate">{f.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {modalError && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{modalError}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => {
                        setModalError(null);
                        setShowChangesConfirm(false);
                      }}
                      className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={handleRequestChanges}
                      className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                    >
                      {isProcessing ? 'Saving...' : 'Save Request'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* APPROVAL CONFIRMATION DIALOG (Requirement 12) */}
            {showApproveConfirm && (
              <div className="absolute inset-0 z-60 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4">
                <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#006B3F] border border-emerald-200 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>

                  <div className="text-center space-y-1.5">
                    <h4 className="text-base font-bold text-slate-900">
                      Approve and publish this submission?
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      This will make <strong>"{selectedItem.title}"</strong> immediately visible to all visitors on the public Opportunity Ghana website and accessible to search.
                    </p>
                  </div>

                  <div className="space-y-2 pt-1">
                    <label className="text-[11px] font-bold text-slate-700 block">
                      Internal Administrator Notes (Optional)
                    </label>
                    <input
                      type="text"
                      value={adminNotesInput}
                      onChange={(e) => setAdminNotesInput(e.target.value)}
                      placeholder="e.g. Verified official website accreditation"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none"
                    />
                  </div>

                  {modalError && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div className="flex-1 space-y-1">
                        <p>{modalError}</p>
                        {selectedItem.pendingImageKey && !isProcessing && (
                          <button
                            type="button"
                            onClick={handleApproveAndPublish}
                            className="inline-flex items-center gap-1 font-bold text-rose-700 hover:underline cursor-pointer"
                          >
                            <RotateCw className="w-3 h-3" />
                            <span>Retry approval &amp; image promotion</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => {
                        setModalError(null);
                        setShowApproveConfirm(false);
                      }}
                      className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={handleApproveAndPublish}
                      className="px-5 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer"
                    >
                      {isProcessing ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Publishing...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#FCD116]" />
                          <span>Approve & Publish</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* REJECTION CONFIRMATION DIALOG (Requirement 11) */}
            {showRejectConfirm && (
              <div className="absolute inset-0 z-60 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4">
                <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95">
                  <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mx-auto">
                    <XCircle className="w-6 h-6" />
                  </div>

                  <div className="text-center space-y-1.5">
                    <h4 className="text-base font-bold text-slate-900">
                      Reject this submission?
                    </h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      This item will <strong>not</strong> be published on Opportunity Ghana. It will be recorded as rejected in the database.
                    </p>
                  </div>

                  <div className="space-y-3 pt-1 text-left">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-slate-800">
                          Reason for rejection <span className="text-rose-600">*</span>
                        </label>
                        <span className="text-[10px] text-slate-400">Visible to submitter in profile</span>
                      </div>

                      {/* Common Reason Pills */}
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {[
                          'Broken or invalid application URL',
                          'Application deadline has already passed',
                          'Duplicate of an existing published opportunity',
                          'Incomplete eligibility details or description',
                          'Unverified offering provider or organization',
                          'Commercial application fee required (policy violation)'
                        ].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setRejectionReasonInput(preset)}
                            className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-[10px] font-medium border border-slate-200 transition-colors text-left cursor-pointer"
                          >
                            + {preset}
                          </button>
                        ))}
                      </div>

                      <textarea
                        rows={2}
                        required
                        value={rejectionReasonInput}
                        onChange={(e) => setRejectionReasonInput(e.target.value)}
                        placeholder="Please provide a clear reason for rejecting this submission..."
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">
                        Internal Notes (Private to administrators)
                      </label>
                      <input
                        type="text"
                        value={adminNotesInput}
                        onChange={(e) => setAdminNotesInput(e.target.value)}
                        placeholder="e.g. Contacted organization; cohort is cancelled"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {modalError && (
                    <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{modalError}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => {
                        setModalError(null);
                        setShowRejectConfirm(false);
                      }}
                      className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={handleRejectSubmission}
                      className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md flex items-center gap-1.5 cursor-pointer"
                    >
                      {isProcessing ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Rejecting...</span>
                        </>
                      ) : (
                        <span>Reject Submission</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
