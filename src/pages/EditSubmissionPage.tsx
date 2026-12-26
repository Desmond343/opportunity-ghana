import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Lock,
  Loader2
} from 'lucide-react';
import { useAuth } from '../services/authContext';
import { buildAuthRedirectPath, savePendingAuthRedirect } from '../utils/authRedirect';
import {
  SaveDraftPayload,
  getMySubmissionById,
  resubmitMySubmission,
  saveMySubmissionDraft
} from '../services/contentSubmissionsService';
import { SubmissionFormFields } from '../components/submissions/SubmissionFormFields';
import { getFieldLabel } from '../utils/submissionDiff';
import type { ContentSubmission } from '../types/database';

interface EditSubmissionPageProps {
  submissionId: string;
  onNavigate: (path: string) => void;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export const EditSubmissionPage: React.FC<EditSubmissionPageProps> = ({
  submissionId,
  onNavigate
}) => {
  const { currentUser, getIdToken } = useAuth();
  const [submission, setSubmission] = useState<ContentSubmission | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadStatus, setLoadStatus] = useState<number>(200);
  const [savingDraft, setSavingDraft] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);
  const [resubmittedSuccess, setResubmittedSuccess] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!currentUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const token = await getIdToken();
        if (!token) {
          if (!cancelled) {
            setLoadStatus(401);
            setLoadError('Your session expired. Please sign in again to edit this submission.');
          }
          return;
        }
        const res = await getMySubmissionById(token, submissionId);
        if (cancelled) return;
        setLoadStatus(res.status);
        if (!res.item) {
          setLoadError(res.error || 'We could not find this submission.');
          setSubmission(null);
        } else {
          setSubmission(res.item);
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.message || 'Could not load this submission right now.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, submissionId]);

  const handleSaveDraft = async (data: SaveDraftPayload) => {
    setSavingDraft(true);
    try {
      const token = await getIdToken();
      if (!token) {
        return { ok: false, error: 'Your session expired. Please sign in again.' };
      }
      const res = await saveMySubmissionDraft(token, submissionId, data);
      if (!res.success || !res.item) {
        return { ok: false, error: res.error || 'Could not save your changes right now.' };
      }
      setSubmission(res.item);
      return {
        ok: true,
        message: res.message || 'Your changes have been saved. This submission has not been resubmitted yet.'
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Could not save your changes right now.' };
    } finally {
      setSavingDraft(false);
    }
  };

  const handleResubmit = async (data: SaveDraftPayload) => {
    setResubmitting(true);
    try {
      const token = await getIdToken();
      if (!token) {
        return { ok: false, error: 'Your session expired. Please sign in again.' };
      }
      const res = await resubmitMySubmission(token, submissionId, data);
      if (!res.success) {
        return { ok: false, error: res.error || 'Could not resubmit your submission right now.' };
      }
      if (res.item) {
        setSubmission(res.item);
      }
      setResubmittedSuccess(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Could not resubmit your submission right now.' };
    } finally {
      setResubmitting(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 font-sans">
        <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Sign In to Edit Submission
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            For security, only the signed-in contributor who created this submission can view and edit it.
          </p>
          <button
            type="button"
            onClick={() => {
              const target = `/my-submissions/${encodeURIComponent(submissionId)}/edit`;
              savePendingAuthRedirect(target);
              onNavigate(buildAuthRedirectPath('login', target));
            }}
            className="px-5 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-sm font-bold cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center space-y-3 font-sans">
        <Loader2 className="w-8 h-8 text-[#006B3F] animate-spin mx-auto" />
        <p className="text-sm text-slate-600 dark:text-slate-300">Loading your submission...</p>
      </div>
    );
  }

  if (resubmittedSuccess) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-16 font-sans">
        <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-emerald-200 dark:border-emerald-800 p-8 sm:p-10 text-center space-y-5 shadow-xs">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            Submission Resubmitted
          </h1>
          <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
            Your corrected submission has been successfully resubmitted. Our team will review the updated information and notify you of any further updates.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/my-submissions')}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-sm font-bold cursor-pointer"
            >
              View My Submissions
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !submission) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-16 font-sans">
        <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            {loadStatus === 403 ? <Lock className="w-6 h-6" /> : <AlertCircle className="w-6 h-6" />}
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {loadStatus === 403 ? 'Access Denied' : 'Submission Not Available'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {loadError || 'We could not load this submission.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/my-submissions')}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#006B3F] text-white text-sm font-bold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to My Submissions</span>
          </button>
        </div>
      </div>
    );
  }

  if (submission.status !== 'changes_requested') {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-16 font-sans">
        <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center mx-auto">
            <FileText className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            This Submission Cannot Be Edited Right Now
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {submission.status === 'resubmitted'
              ? 'Your corrected submission has been sent for another review.'
              : `Submissions can only be edited when an administrator requests corrections. Current status: ${submission.status.replace('_', ' ')}.`}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/my-submissions')}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#006B3F] text-white text-sm font-bold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to My Submissions</span>
          </button>
        </div>
      </div>
    );
  }

  const instructions = submission.correctionInstructions || submission.adminNotes || '';
  const flaggedFields = Array.isArray(submission.correctionFields) ? submission.correctionFields : [];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 font-sans">
      {/* Administrator Correction Instructions Card */}
      <div className="rounded-3xl border-2 border-blue-300 dark:border-blue-700 bg-blue-50/90 dark:bg-blue-950/45 p-5 sm:p-6 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-blue-950 dark:text-blue-100">
                Administrator&apos;s Correction Instructions
              </h2>
              <p className="text-xs text-blue-800 dark:text-blue-300">
                {submission.correctionRequestedAt
                  ? `Requested on ${formatDateTime(submission.correctionRequestedAt)}`
                  : 'Please review and update the requested information below.'}
                {submission.correctionRequestCount && submission.correctionRequestCount > 1
                  ? ` • Request #${submission.correctionRequestCount}`
                  : ''}
              </p>
            </div>
          </div>
        </div>

        <p className="text-sm text-blue-950 dark:text-blue-100 leading-relaxed whitespace-pre-line bg-white/75 dark:bg-slate-900/50 rounded-2xl p-4 border border-blue-200/80 dark:border-blue-800/70">
          {instructions || 'Please review your submission details and update any incomplete or inaccurate information.'}
        </p>

        {flaggedFields.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
              Highlighted fields to review:
            </span>
            {flaggedFields.map((key) => (
              <span
                key={key}
                className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-900 dark:text-amber-200"
              >
                {getFieldLabel(submission.contentType, key)}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Reused Submission Form in Edit Mode */}
      <SubmissionFormFields
        key={submission.id}
        contentType={submission.contentType}
        mode="edit"
        initialValues={submission}
        highlightedFields={flaggedFields}
        userId={currentUser?.id}
        existingImageUrl={submission.imageUrl}
        existingImageStorageKey={submission.imageStorageKey}
        existingPendingImageKey={submission.pendingImageKey}
        existingImageFileName={submission.imageFileName}
        existingImageUploadedAt={submission.imageUploadedAt}
        getAuthToken={getIdToken}
        onBack={() => onNavigate('/my-submissions')}
        onSaveDraft={handleSaveDraft}
        onResubmit={handleResubmit}
        savingDraft={savingDraft}
        resubmitting={resubmitting}
        acknowledgement={
          submission.manualVersion
            ? {
                acknowledged: true,
                manualVersion: submission.manualVersion,
                acknowledgedAt: submission.acknowledgedAt || submission.createdAt
              }
            : undefined
        }
      />
    </div>
  );
};
