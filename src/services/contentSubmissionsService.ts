import {
  ContentSubmission,
  ContentSubmissionMetrics,
  ContentSubmissionStatus,
  ContentSubmissionType,
  ContentSkillLevel
} from '../types/database';

export const SUBMISSION_MANUAL_VERSION = '1.0';
const ACK_STORAGE_KEY = 'og_submission_manual_ack_v1';

export interface ManualAcknowledgement {
  acknowledged: boolean;
  manualVersion: string;
  acknowledgedAt: string;
}

export interface SubmitContentPayload {
  submissionId?: string;
  contentType: ContentSubmissionType;
  title: string;
  category: string;
  description: string;

  // Opportunity
  organizationName?: string;
  eligibilityRequirements?: string;
  location?: string;
  deadline?: string;
  fundingType?: string;
  fundingAmount?: string;
  applicationUrl?: string;
  sourceUrl?: string;
  contactInfo?: string;

  // Resource
  intendedAudience?: string;
  subjectOrTopic?: string;
  accessUrl?: string;
  originalSource?: string;

  // Skill
  learningOutcomes?: string;
  learningLevel?: ContentSkillLevel;
  relatedLearningResources?: string;

  // Shared optional
  additionalInfo?: string;
  contributorEmail?: string;
  contributorName?: string;
  imageUrl?: string;
  imageStorageKey?: string;
  pendingImageKey?: string;
  imageFileName?: string;
  imageUploadedAt?: string;

  // Spam honeypot
  website?: string;

  // Manual acknowledgement
  manualAcknowledged: boolean;
  manualVersion: string;
  acknowledgedAt: string;
}

export interface SubmissionNotificationOutcome {
  event: string;
  status: 'sent' | 'skipped' | 'failed';
  notificationId?: string;
  reason?: string;
  error?: string;
}

export interface SubmitContentResponse {
  success: boolean;
  id?: string;
  contentType?: ContentSubmissionType;
  status?: ContentSubmissionStatus;
  submittedAt?: string;
  notificationStatus?: 'sent' | 'skipped' | 'failed';
  message?: string;
  error?: string;
  code?: string;
}

export interface ListContentSubmissionsResponse {
  success: boolean;
  items: ContentSubmission[];
  metrics: ContentSubmissionMetrics;
  error?: string;
}

export interface UpdateContentSubmissionResponse {
  success: boolean;
  item?: ContentSubmission;
  notification?: SubmissionNotificationOutcome;
  message?: string;
  error?: string;
}

export interface PublishContentSubmissionResponse {
  success: boolean;
  collection?: 'opportunities' | 'resources' | 'skills';
  publishedEntityId?: string;
  publishedEntitySlug?: string;
  publishedUrl?: string;
  publishedEntity?: Record<string, any>;
  notification?: SubmissionNotificationOutcome;
  item?: ContentSubmission;
  message?: string;
  error?: string;
}

export function getManualAcknowledgement(): ManualAcknowledgement | null {
  try {
    const raw = window.sessionStorage.getItem(ACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ManualAcknowledgement;
    if (
      parsed &&
      parsed.acknowledged === true &&
      parsed.manualVersion === SUBMISSION_MANUAL_VERSION &&
      typeof parsed.acknowledgedAt === 'string' &&
      Number.isFinite(Date.parse(parsed.acknowledgedAt))
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveManualAcknowledgement(): ManualAcknowledgement {
  const ack: ManualAcknowledgement = {
    acknowledged: true,
    manualVersion: SUBMISSION_MANUAL_VERSION,
    acknowledgedAt: new Date().toISOString()
  };
  try {
    window.sessionStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(ack));
  } catch {}
  return ack;
}

export function clearManualAcknowledgement(): void {
  try {
    window.sessionStorage.removeItem(ACK_STORAGE_KEY);
  } catch {}
}

export async function submitContent(
  payload: SubmitContentPayload,
  authToken?: string | null
): Promise<SubmitContentResponse> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const resp = await fetch('/api/content-submissions', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.success) {
      console.warn('[ContentSubmissionsService] Submission failed:', {
        contentType: payload.contentType,
        status: resp.status,
        code: data.code || 'request_failed'
      });
      return {
        success: false,
        code: data.code,
        error: data.error || 'Unable to save your submission right now. Please check your details and try again.'
      };
    }

    return data as SubmitContentResponse;
  } catch (err: any) {
    console.warn('[ContentSubmissionsService] Network error during submission:', err?.message || 'unknown');
    return {
      success: false,
      code: 'network_error',
      error: 'A network error occurred while submitting. Please check your connection and try again.'
    };
  }
}

export async function listAdminContentSubmissions(
  token: string,
  filters?: { type?: string; status?: string; search?: string }
): Promise<ListContentSubmissionsResponse> {
  const params = new URLSearchParams();
  if (filters?.type && filters.type !== 'all') params.set('type', filters.type);
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.search && filters.search.trim()) params.set('search', filters.search.trim());

  const qs = params.toString();
  const resp = await fetch(`/api/admin/content-submissions${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.success) {
    throw new Error(data.error || 'Failed to load content submissions.');
  }
  return data as ListContentSubmissionsResponse;
}

export async function updateAdminContentSubmission(
  token: string,
  id: string,
  updates: Partial<ContentSubmission>
): Promise<UpdateContentSubmissionResponse> {
  const resp = await fetch(`/api/admin/content-submissions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(updates)
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.success) {
    throw new Error(data.error || 'Failed to update submission.');
  }
  return data as UpdateContentSubmissionResponse;
}

export async function publishAdminContentSubmission(
  token: string,
  id: string
): Promise<PublishContentSubmissionResponse> {
  const resp = await fetch(`/api/admin/content-submissions/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.success) {
    throw new Error(data.error || 'Failed to publish submission.');
  }
  return data as PublishContentSubmissionResponse;
}

export interface MySubmissionResponse {
  success: boolean;
  item?: ContentSubmission;
  error?: string;
}

export interface MySubmissionsListResponse {
  success: boolean;
  items: ContentSubmission[];
  error?: string;
}

export interface SaveDraftPayload {
  title?: string;
  category?: string;
  description?: string;
  organizationName?: string;
  eligibilityRequirements?: string;
  location?: string;
  deadline?: string;
  fundingType?: string;
  fundingAmount?: string;
  applicationUrl?: string;
  sourceUrl?: string;
  contactInfo?: string;
  intendedAudience?: string;
  subjectOrTopic?: string;
  accessUrl?: string;
  originalSource?: string;
  learningOutcomes?: string;
  learningLevel?: ContentSkillLevel;
  relatedLearningResources?: string;
  additionalInfo?: string;
  contributorName?: string;
  contributorEmail?: string;
  imageUrl?: string;
  imageStorageKey?: string;
  pendingImageKey?: string;
  imageFileName?: string;
  imageUploadedAt?: string;
  removeImage?: boolean;
}

export async function listMySubmissions(token: string): Promise<MySubmissionsListResponse> {
  const resp = await fetch('/api/my-submissions', {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.success) {
    throw new Error(data.error || 'Could not load your submissions.');
  }
  return data as MySubmissionsListResponse;
}

export async function getMySubmissionById(
  token: string,
  id: string
): Promise<{ item?: ContentSubmission; status: number; error?: string }> {
  const resp = await fetch(`/api/my-submissions/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.success) {
    return {
      status: resp.status,
      error: data.error || 'Could not load submission.'
    };
  }
  return { status: resp.status, item: data.item as ContentSubmission };
}

export async function saveMySubmissionDraft(
  token: string,
  id: string,
  payload: SaveDraftPayload
): Promise<UpdateContentSubmissionResponse> {
  const resp = await fetch(`/api/my-submissions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.success) {
    return {
      success: false,
      error: data.error || 'Could not save your changes right now.'
    };
  }
  return data as UpdateContentSubmissionResponse;
}

export async function resubmitMySubmission(
  token: string,
  id: string,
  payload: SaveDraftPayload
): Promise<UpdateContentSubmissionResponse> {
  const resp = await fetch(`/api/my-submissions/${encodeURIComponent(id)}/resubmit`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.success) {
    return {
      success: false,
      error: data.error || 'Could not resubmit your submission right now.'
    };
  }
  return data as UpdateContentSubmissionResponse;
}

export async function deleteAdminContentSubmission(
  token: string,
  id: string
): Promise<void> {
  const resp = await fetch(`/api/admin/content-submissions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.success) {
    throw new Error(data.error || 'Failed to delete submission.');
  }
}
