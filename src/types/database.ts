/**
 * Opportunity Ghana - Database Entity Types & Schema Definitions
 */

export type UserRole = 'user' | 'admin' | 'editor' | 'moderator' | 'organization';

export interface NotificationPreferences {
  inAppSubmissionUpdates: boolean;
  emailSubmissionUpdates: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  photoURL?: string;
  photoStorageKey?: string;
  role: UserRole;
  location?: string;
  region?: string;
  educationLevel?: string;
  university?: string;
  course?: string;
  graduationYear?: number;
  skills?: string[];
  careerInterests?: string[];
  preferredOpportunityTypes?: string[];
  preferredLocations?: string[];
  notificationPreferences?: NotificationPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  logo?: string;
  description: string;
  website?: string;
  organizationType: 'university' | 'corporate' | 'ngo' | 'government' | 'foundation' | 'startup' | 'international';
  location: string;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
}

export type OpportunityStatus = 'draft' | 'pending_review' | 'verified' | 'published' | 'closed' | 'archived' | 'pending' | 'approved' | 'rejected';
export type VerificationStatus = 'verified' | 'needs_verification' | 'warning' | 'closed';

export type OpportunityCategory =
  | 'Jobs'
  | 'Scholarships'
  | 'Internships'
  | 'Grants'
  | 'Fellowships'
  | 'Admissions'
  | 'Training'
  | 'Competitions'
  | 'Government Programmes'
  | 'Graduate Programmes'
  | 'Study Abroad'
  | 'Entrepreneurship';

export interface Opportunity {
  id: string;
  title: string;
  slug: string;
  description: string;
  detailedOverview?: string;
  organizationId: string;
  organizationName?: string;
  organizationLogo?: string;
  category: OpportunityCategory | string;
  subcategory?: string;
  opportunityType: string; // e.g. "Full-time", "Partial Scholarship", "Undergraduate", "Remote"
  location: string; // e.g. "Accra, Ghana", "Kumasi, Ghana", "Remote"
  locationType?: 'ghana' | 'abroad' | 'online' | string;
  country: string;
  destinationCountry?: string;
  region: string; // e.g. "Greater Accra", "Ashanti", "Western", "Northern"
  
  // Eligibility
  eligibleCountries?: string[];
  isGhanaEligible?: boolean;
  educationLevel?: string; // e.g. "Undergraduate", "Masters", "SHS Graduate", "Any"
  fieldOfStudy?: string;
  experienceLevel?: string; // e.g. "Entry Level", "Mid Level", "Student"
  ageRequirement?: string;
  nationality?: string; // e.g. "Ghanaian citizens only", "All nationalities"
  
  // Specific Job & Internship Metadata
  workArrangement?: 'On-site' | 'Hybrid' | 'Remote' | string;
  employmentType?: 'Full-time' | 'Part-time' | 'Contract' | 'Internship' | 'Temporary' | 'Freelance' | 'Graduate Programme' | string;
  internshipType?: 'Paid' | 'Unpaid' | 'Not Specified' | string;
  salary?: string;
  salaryCurrency?: string;
  salaryFrequency?: 'monthly' | 'yearly' | 'hourly' | 'project' | string;
  duration?: string;
  startDate?: string;
  endDate?: string;
  skills?: string[];
  responsibilities?: string[];
  visaSupport?: string;
  relocationSupport?: string;
  employerWebsite?: string;
  isDeadlineSpecified?: boolean;

  // Benefits
  fundingType?: string; // e.g. "Fully Funded", "Tuition Only", "Paid", "Unpaid Stipend", "Grant"
  fundingAmount?: string;
  funding?: string;
  tuition?: string;
  accommodation?: string;
  stipend?: string;
  travel?: string;
  otherBenefits?: string;
  benefits: string[];
  
  // Media & Attachments
  imageUrl?: string;
  imagePath?: string;
  imageStorageKey?: string;
  pendingImageKey?: string;
  approvedImageUrl?: string;
  imageUploadedAt?: string;
  imageSourceUrl?: string;
  imageSourceName?: string;
  imageLicense?: string;

  // Application
  requirements: string[];
  documentsRequired?: string[];
  applicationUrl: string;
  officialApplicationUrl?: string;
  applicationMethod: 'online_form' | 'email' | 'external_portal' | 'in_person';
  applicationInstructions?: string;
  deadline: string; // ISO date string or formatted date
  deadlineAt?: string; // Optional precise timestamp
  deadlineTimezone?: string; // e.g. 'GMT', 'UTC', 'Africa/Accra'
  openingDate?: string;
  previousDeadline?: string;
  nextOpeningDate?: string;
  nextOpeningType?: 'confirmed' | 'estimated' | 'unknown';
  nextOpeningNote?: string;
  lastCycleYear?: string;
  academicYear?: string;
  studyLevel?: string;
  fundingDetails?: string;
  
  // Verification & Editorial
  sourceName?: string;
  sourceUrl?: string;
  sourceLastChecked?: string;
  status: OpportunityStatus;
  verificationStatus: VerificationStatus;
  lastVerifiedAt?: string;
  verificationNotes?: string;
  verifiedBy?: string;
  isResearchDiscovered?: boolean;
  researchRunId?: string;

  // User Submission & Moderation Fields
  submittedBy?: string;
  submittedByName?: string;
  submittedByEmail?: string;
  submittedByUserId?: string;
  createdByUserId?: string;
  isUserSubmitted?: boolean;
  submissionStatus?: SubmissionStatus;
  submittedAt?: string;
  contactEmail?: string;
  contactPhone?: string;
  contactInfo?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewedByEmail?: string;
  rejectionReason?: string;
  adminNotes?: string;
  
  // Audit & Authorship
  createdByEmail?: string;
  createdByName?: string;
  lastEditedByEmail?: string;
  lastEditedByName?: string;
  verifiedByEmail?: string;
  publishedByEmail?: string;
  publishedAt?: string;
  closedAt?: string;
  archivedAt?: string;

  createdAt: string;
  updatedAt: string;
  views?: number;
  saves?: number;
  featured?: boolean;
  featuredInSlideshow?: boolean;
  slideshowPriority?: number;
  customNavigationPath?: string;
  institutionSlug?: string;
  tags?: string[];
}

export type ResourceType =
  | 'course'
  | 'certification'
  | 'training'
  | 'bootcamp'
  | 'workshop'
  | 'event'
  | 'learning_resource'
  | 'ebook_pdf'
  | 'tutorial_video'
  | 'research_report'
  | 'study_guide'
  | 'other_material';

export type ResourceCategory =
  | 'Technology'
  | 'Business'
  | 'Finance'
  | 'Healthcare'
  | 'Engineering'
  | 'Agriculture'
  | 'Marketing'
  | 'Design'
  | 'Data'
  | 'Cybersecurity'
  | 'AI'
  | 'Education'
  | 'Entrepreneurship'
  | 'Professional Development';

export type SubmissionStatus = 'pending' | 'approved' | 'rejected' | 'changes_requested';

export type CourseCostType =
  | 'free'
  | 'free_to_audit'
  | 'free_with_paid_certificate'
  | 'paid';

export type CertificateType =
  | 'Included Free'
  | 'Optional Paid Certificate'
  | 'Professional Certification'
  | 'Digital Skill Badge'
  | 'Statement of Participation'
  | 'Certificate of Completion'
  | 'free'
  | 'paid'
  | 'None'
  | (string & {});

export interface Resource {
  id: string;
  title: string;
  slug: string;
  description: string;
  providerId: string;
  providerName?: string;
  institution?: string;
  providerLogo?: string;
  providerWebsiteUrl?: string;
  providerWebsite?: string;
  resourceType: ResourceType;
  category: ResourceCategory | string;
  subcategory?: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced' | 'All Levels' | 'Not specified';
  format: 'Self-paced Online' | 'Live Online' | 'In-person' | 'Hybrid' | 'Recorded' | 'Cohort-based';
  location?: string;
  duration: string;
  workload?: string;
  estimatedWorkload?: string;
  cost: number;
  currency: string;
  isFree: boolean;
  costType?: CourseCostType;
  costDescription?: string;
  pricingFrequency?: 'one-time' | 'monthly' | 'annual' | 'free';
  freeStatus?: string;
  freeAccessType?: string;
  hasCertificate: boolean;
  certificateType?: CertificateType;
  certificateDetails?: string;
  certificateStatus?: string;
  certificateCost?: string;
  financialAid?: boolean;
  financialAidUrl?: string;
  startDate?: string;
  endDate?: string;
  enrollmentDeadline?: string;
  enrollmentNotes?: string;
  assessmentMethod?: string;
  geographicRestrictions?: string;
  requiredSoftware?: string;
  skills: string[];
  prerequisites?: string[];
  whoIsThisFor?: string[];
  whatYouWillLearn?: string[];
  learningOutcomes?: string[];
  enrollmentUrl: string;
  courseUrl?: string;
  officialCourseUrl?: string;
  language?: string;
  subtitles?: string[] | string;
  ghanaAccessibility?: string;
  accreditationNotes?: string;
  imageUrl?: string;
  imagePath?: string;
  imageStorageKey?: string;
  pendingImageKey?: string;
  approvedImageUrl?: string;
  imageUploadedAt?: string;
  imageSourceUrl?: string;
  imageSourceName?: string;

  // Pricing & Accessibility Details
  pricingModel?: 'one-time' | 'monthly' | 'subscription' | 'annual' | 'per-course' | 'per-exam' | 'free';
  targetAudience?: string;
  paymentNotes?: string;
  accessGhanaNotes?: string;
  
  // Non-course educational material metadata (optional, backward-compatible)
  author?: string;
  publicationDate?: string;
  fileFormat?: string;
  resourceFormat?: string;
  originalSource?: string;

  // Verification & Editorial
  sourceUrl?: string;
  status: OpportunityStatus | SubmissionStatus;
  verificationStatus?: VerificationStatus;
  lastVerifiedAt?: string;
  lastPriceVerifiedAt?: string;
  verificationNotes?: string;
  
  // User Submission & Moderation Fields
  submittedBy?: string; // Authenticated user UID
  submittedByName?: string;
  submittedByEmail?: string;
  contactEmail?: string;
  contactPhone?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  adminNotes?: string;

  // Audit & Authorship
  createdByEmail?: string;
  createdByName?: string;
  createdByUserId?: string;
  isUserSubmitted?: boolean;
  submissionStatus?: 'pending' | 'approved' | 'rejected' | 'changes_requested';
  submittedAt?: string;
  contactInfo?: string;
  lastEditedByEmail?: string;
  lastEditedByName?: string;
  verifiedByEmail?: string;
  publishedByEmail?: string;
  publishedAt?: string;

  createdAt: string;
  updatedAt: string;
  views: number;
  saves: number;
}

export type SkillStatus = 'published' | 'pending' | 'review' | 'rejected' | 'archived';
export type SkillLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'All Levels';
export type SkillDemandLevel = 'High' | 'Very High' | 'Growing' | 'Stable';

export interface SkillLearningResource {
  title: string;
  provider: string;
  url: string;
  isFree?: boolean;
  type?: string;
}

export interface Skill {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  detailedDescription?: string;
  level?: SkillLevel;
  demandLevel?: SkillDemandLevel;
  whatItIsUsedFor?: string[];
  whyUsefulInGhana?: string;
  careerOpportunities?: string[];
  topCareers?: string[];
  relatedJobs?: string[];
  industries?: string[];
  prerequisites?: string[];
  toolsAndSoftware?: string[];
  relatedSkills: string[];
  certifications?: string[];
  practicalProjects?: string[];
  learningResources?: SkillLearningResource[];
  source?: string;
  sourceUrl?: string;
  verificationStatus?: 'verified' | 'official' | 'partner';
  lastVerifiedAt?: string;
  imageUrl?: string;
  imageAlt?: string;
  imagePath?: string;
  imageStorageKey?: string;
  imageFileName?: string;
  imageUploadedAt?: string;
  status?: SkillStatus;
  views?: number;
  saves?: number;
  isCustom?: boolean;
  isUserSubmitted?: boolean;
  submissionId?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Submission {
  id: string;
  type: 'opportunity' | 'resource' | 'organization';
  title: string;
  organizationName: string;
  submittedByEmail: string;
  submittedByName: string;
  submittedByUserId?: string;
  category?: string;
  location?: string;
  data: Partial<Opportunity | Resource | Organization>;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  publishedAt?: string;
  rejectionReason?: string;
  imageUrl?: string;
  imageStorageKey?: string;
  pendingImageKey?: string;
  approvedImageUrl?: string;
  imageUploadedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContentReport {
  id: string;
  targetType: 'opportunity' | 'resource';
  targetId: string;
  targetTitle: string;
  reason: 'expired' | 'broken_link' | 'incorrect_info' | 'suspected_scam' | 'duplicate' | 'other';
  details: string;
  reportedBy?: string;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  createdAt: string;
}

export type FeedbackCategory =
  | 'General Feedback'
  | 'Share My Experience'
  | 'Suggest an Improvement'
  | 'Report a Problem'
  | 'Website Bug or Technical Issue'
  | 'Other';

export type FeedbackStatus = 'new' | 'under_review' | 'resolved' | 'closed';

export interface UserFeedback {
  id: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  affectedPage?: string;
  email?: string;
  userId?: string | null;
  status: FeedbackStatus;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface FeedbackMetrics {
  total: number;
  new: number;
  under_review: number;
  resolved: number;
  closed: number;
}

export interface AlertSubscription {
  id: string;
  userId?: string;
  email: string;
  phone?: string;
  whatsappEnabled?: boolean;
  categories: string[];
  regions?: string[];
  frequency: 'instant' | 'daily' | 'weekly';
  status: 'active' | 'unsubscribed';
  active: boolean;
  source?: string;
  consentGiven?: boolean;
  consentTimestamp?: string | null;
  unsubscribeToken?: string;
  unsubscribeUrl?: string;
  lastAlertSentAt?: string | null;
  lastAlertTitle?: string | null;
  sentOpportunityIds?: string[];
  alertsCount?: number;
  unsubscribedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface AlertSubscriberMetrics {
  total: number;
  active: number;
  unsubscribed: number;
  newThisMonth: number;
  newThisWeek: number;
}

export interface GoogleSheetsConfig {
  isConnected: boolean;
  connectionState?: 'connected' | 'refreshable' | 'reauth_required' | 'not_connected' | 'error';
  isAuthorized?: boolean;
  needsReconnect?: boolean;
  authError?: string | null;
  lastAuthErrorAt?: string | null;
  hasActiveConfiguration?: boolean;
  connectedEmail?: string;
  connectedAt?: string | null;
  spreadsheetId?: string;
  spreadsheetName?: string;
  sheetName?: string;
  spreadsheetUrl?: string;
  lastSyncAt?: string | null;
  lastSyncCount?: number;
  lastSyncStatus?: 'success' | 'failed' | 'idle';
  lastSyncError?: string | null;
  hasCredentials?: boolean;
  hasServerOAuthCredentials?: boolean;
  hasPopupOAuthClientId?: boolean;
  hasRefreshToken?: boolean;
  autoRefreshReady?: boolean;
  tokenExpiresAt?: number | null;
  tokenStatus?: 'valid' | 'expiring_soon' | 'expired' | 'missing';
  authMode?: 'offline_auto_refresh' | 'popup_short_lived' | 'disconnected';
  clientIdConfigured?: boolean;
  clientIdMasked?: string;
  redirectUri?: string;
}

export type SuccessStoryStatus = 'draft' | 'pending' | 'published' | 'rejected' | 'archived';

export interface SuccessStory {
  id: string;
  slug: string;
  title: string;
  storytellerName: string;
  personName?: string;
  storytellerRole?: string;
  personRoleOrTitle?: string;
  storytellerAvatar?: string;
  imageUrl?: string;
  imagePath?: string;
  benefitedOpportunityTitle: string;
  opportunityBenefitedFrom?: string;
  benefitedOpportunityId?: string;
  opportunityId?: string;
  opportunitySlug?: string;
  opportunityCategory?: string;
  institutionOrCareer?: string;
  institutionOrCareerInfo?: string;
  location?: string;
  year?: string;
  quote?: string;
  summary?: string;
  content: string;
  storyContent?: string;
  keyTakeaways?: string[];
  keyAdvice?: string;
  status: SuccessStoryStatus;
  isFeatured?: boolean;
  featured?: boolean;
  publishedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  verificationStatus?: 'verified' | 'needs_verification' | 'warning' | 'closed';
  createdAt: string;
  updatedAt: string;
}

export interface SuccessStoryMetrics {
  total: number;
  published: number;
  draft: number;
  pending: number;
  rejected: number;
  archived: number;
}

export interface PipelineMetrics {
  totalOpportunities: number;
  publishedCount: number;
  draftCount: number;
  pendingReviewCount: number;
  needsVerificationCount: number;
  closingSoonCount: number;
  closedCount: number;
  totalResources: number;
  pendingResourceSubmissions: number;
  totalUsers: number;
  totalOrganizations: number;
  pendingSubmissionsCount: number;
  openReportsCount: number;
  successStoriesMetrics?: SuccessStoryMetrics;
}

export interface AuditLogEntry {
  id: string;
  entityType: 'opportunity' | 'resource' | 'organization' | 'submission' | 'success_story' | 'alert_subscribers';
  entityId: string;
  entityTitle: string;
  action:
    | 'created'
    | 'updated'
    | 'verified'
    | 'published'
    | 'unpublished'
    | 'closed'
    | 'archived'
    | 'duplicated'
    | 'deleted'
    | 'bulk_action'
    | 'exported';
  performedByEmail: string;
  performedByName: string;
  timestamp: string;
  details?: string;
  changesSummary?: string;
  previousStatus?: string;
  newStatus?: string;
}

export interface DuplicateMatch {
  existingItem: Opportunity;
  confidence: number; // 0 - 100
  reasons: string[];
}

export type ContentSubmissionType = 'opportunity' | 'resource' | 'skill';

export type ContentSubmissionStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'changes_requested'
  | 'resubmitted';

export type ContentSkillLevel = 'beginner' | 'intermediate' | 'advanced';

export type SubmissionNotificationType =
  | 'received'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'correction_requested'
  | 'resubmitted'
  | 'published';

export type SubmissionNotificationStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'changes_requested'
  | 'resubmitted'
  | 'published';

export interface UserNotification {
  notificationId: string;
  userId: string;
  submissionId: string;
  submissionTitle: string;
  submissionType: ContentSubmissionType;
  submissionCategory?: string;
  notificationType: SubmissionNotificationType;
  title: string;
  message: string;
  status: SubmissionNotificationStatus;
  isRead: boolean;
  createdAt: string;
  actionUrl?: string;
}

export interface ContentSubmissionSnapshot {
  title: string;
  category: string;
  description: string;
  primaryUrl?: string;
  sourceUrl?: string;
  organizationName?: string;
  eligibilityRequirements?: string;
  location?: string;
  deadline?: string;
  fundingType?: string;
  fundingAmount?: string;
  applicationUrl?: string;
  contactInfo?: string;
  intendedAudience?: string;
  subjectOrTopic?: string;
  accessUrl?: string;
  originalSource?: string;
  learningOutcomes?: string;
  learningLevel?: ContentSkillLevel;
  relatedLearningResources?: string;
  additionalInfo?: string;
  imageUrl?: string;
  imageFileName?: string;
}

export type ContentSubmissionHistoryEvent =
  | 'submitted'
  | 'under_review'
  | 'correction_requested'
  | 'draft_saved'
  | 'resubmitted'
  | 'approved'
  | 'published'
  | 'rejected';

export interface ContentSubmissionHistoryEntry {
  event: ContentSubmissionHistoryEvent;
  timestamp: string;
  actor?: string;
  note?: string;
  changedFields?: string[];
}

export interface ContentSubmission {
  id: string;
  contentType: ContentSubmissionType;
  title: string;
  category: string;
  description: string;
  primaryUrl?: string;
  sourceUrl?: string;

  // Opportunity fields
  organizationName?: string;
  eligibilityRequirements?: string;
  location?: string;
  deadline?: string;
  fundingType?: string;
  fundingAmount?: string;
  applicationUrl?: string;
  contactInfo?: string;

  // Resource fields
  intendedAudience?: string;
  subjectOrTopic?: string;
  accessUrl?: string;
  originalSource?: string;

  // Skill fields
  learningOutcomes?: string;
  learningLevel?: ContentSkillLevel;
  relatedLearningResources?: string;

  // Shared optional notes & preserved media metadata
  additionalInfo?: string;
  imageUrl?: string;
  imageStorageKey?: string;
  imageFileName?: string;
  imageUploadedAt?: string;
  pendingImageKey?: string;

  // Manual acknowledgement
  manualAcknowledged: boolean;
  manualVersion: string;
  acknowledgedAt: string;

  // Contributor metadata
  contributorId?: string;
  contributorEmail?: string;
  contributorName?: string;

  // Review workflow
  status: ContentSubmissionStatus;
  adminNotes: string;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  publishedEntityId?: string;
  publishedEntitySlug?: string;
  publishedAt?: string;

  // Correction request & resubmission tracking
  correctionInstructions?: string;
  correctionRequestedAt?: string;
  correctionRequestedBy?: string;
  correctionFields?: string[];
  correctionRequestCount?: number;
  resubmittedAt?: string;
  resubmissionCount?: number;
  lastModifiedAt?: string;
  originalData?: ContentSubmissionSnapshot;
  previousSubmissionData?: ContentSubmissionSnapshot;
  submissionHistory?: ContentSubmissionHistoryEntry[];

  // Notification delivery status (safe metadata for admins — no private notification history)
  lastNotificationEvent?: SubmissionNotificationType;
  lastNotificationStatus?: 'sent' | 'skipped' | 'failed';
  lastNotificationAt?: string;
  lastNotificationError?: string;

  submittedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContentSubmissionMetrics {
  total: number;
  pending: number;
  under_review: number;
  resubmitted: number;
  approved: number;
  rejected: number;
  changes_requested: number;
  byType: {
    opportunity: number;
    resource: number;
    skill: number;
  };
  pendingByType: {
    opportunity: number;
    resource: number;
    skill: number;
  };
}


