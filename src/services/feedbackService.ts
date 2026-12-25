import type {
  FeedbackCategory,
  FeedbackMetrics,
  FeedbackStatus,
  UserFeedback
} from '../types/database';

export const FEEDBACK_CATEGORIES: FeedbackCategory[] = [
  'General Feedback',
  'Share My Experience',
  'Suggest an Improvement',
  'Report a Problem',
  'Website Bug or Technical Issue',
  'Other'
];

export const FEEDBACK_STATUS_OPTIONS: Array<{ value: FeedbackStatus; label: string }> = [
  { value: 'new', label: 'New' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'closed', label: 'Closed' }
];

export interface SubmitFeedbackPayload {
  category: FeedbackCategory;
  subject: string;
  message: string;
  affectedPage?: string;
  email?: string;
  website?: string; // honeypot
}

export interface SubmitFeedbackResult {
  success: boolean;
  id?: string;
  message: string;
}

export const FeedbackService = {
  async submitFeedback(
    payload: SubmitFeedbackPayload,
    authToken?: string | null
  ): Promise<SubmitFeedbackResult> {
    const body: Record<string, string> = {
      category: payload.category,
      subject: payload.subject.trim(),
      message: payload.message.trim()
    };
    if (payload.affectedPage?.trim()) {
      body.affectedPage = payload.affectedPage.trim();
    }
    if (payload.email?.trim()) {
      body.email = payload.email.trim();
    }
    if (payload.website) {
      body.website = payload.website;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json'
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const response = await fetch('/api/feedback', {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.success) {
      throw new Error(
        data?.error || 'Unable to submit your feedback right now. Please try again in a moment.'
      );
    }

    return {
      success: true,
      id: data.id,
      message:
        data.message ||
        'Thank you for helping us improve Opportunity Ghana! Your feedback has been received.'
    };
  },

  async listAdminFeedback(
    filters: { category?: string; status?: string; search?: string },
    token: string
  ): Promise<{ items: UserFeedback[]; metrics: FeedbackMetrics }> {
    const qs = new URLSearchParams();
    if (filters.category && filters.category !== 'all') qs.set('category', filters.category);
    if (filters.status && filters.status !== 'all') qs.set('status', filters.status);
    if (filters.search?.trim()) qs.set('search', filters.search.trim());

    const queryString = qs.toString();
    const response = await fetch(`/api/admin/feedback${queryString ? `?${queryString}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.success) {
      throw new Error(data?.error || 'Could not load feedback submissions.');
    }

    return {
      items: Array.isArray(data.items) ? data.items : [],
      metrics: data.metrics || {
        total: 0,
        new: 0,
        under_review: 0,
        resolved: 0,
        closed: 0
      }
    };
  },

  async updateAdminFeedback(
    id: string,
    updates: { status?: FeedbackStatus; adminNotes?: string },
    token: string
  ): Promise<UserFeedback | null> {
    const response = await fetch(`/api/admin/feedback/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(updates)
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.success) {
      throw new Error(data?.error || 'Could not update feedback submission.');
    }
    return data.item || null;
  },

  async deleteAdminFeedback(id: string, token: string): Promise<void> {
    const response = await fetch(`/api/admin/feedback/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.success) {
      throw new Error(data?.error || 'Could not delete feedback submission.');
    }
  }
};
