import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Inbox,
  Lightbulb,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  XCircle
} from 'lucide-react';
import { useAuth } from '../services/authContext';
import { buildAuthRedirectPath, savePendingAuthRedirect } from '../utils/authRedirect';
import { listMySubmissions } from '../services/contentSubmissionsService';
import { OpportunitiesService } from '../services/opportunitiesService';
import { ResourcesService } from '../services/resourcesService';
import { getFieldLabel } from '../utils/submissionDiff';
import type {
  ContentSubmission,
  ContentSubmissionStatus,
  ContentSubmissionType,
  Opportunity,
  Resource
} from '../types/database';

interface MySubmissionsPageProps {
  onNavigate: (path: string) => void;
}

type DisplayStatus =
  | 'pending'
  | 'under_review'
  | 'changes_requested'
  | 'resubmitted'
  | 'approved'
  | 'published'
  | 'rejected';

function getEffectiveStatus(sub: ContentSubmission): DisplayStatus {
  if (sub.status === 'approved' && sub.publishedEntityId) {
    return 'published';
  }
  return sub.status;
}

function getStatusBadge(status: DisplayStatus) {
  switch (status) {
    case 'pending':
      return {
        label: 'Pending Review',
        icon: Clock,
        className:
          'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70'
      };
    case 'under_review':
      return {
        label: 'Under Review',
        icon: Clock,
        className:
          'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70'
      };
    case 'changes_requested':
      return {
        label: 'Correction Requested',
        icon: AlertCircle,
        className:
          'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70'
      };
    case 'resubmitted':
      return {
        label: 'Resubmitted',
        icon: RotateCcw,
        className:
          'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/70'
      };
    case 'approved':
      return {
        label: 'Approved',
        icon: CheckCircle2,
        className:
          'bg-emerald-50 text-[#006B3F] border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
      };
    case 'published':
      return {
        label: 'Published',
        icon: Sparkles,
        className:
          'bg-emerald-100 text-[#006B3F] border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700'
      };
    case 'rejected':
      return {
        label: 'Rejected',
        icon: XCircle,
        className:
          'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900/60'
      };
  }
}

function getTypeMeta(type: ContentSubmissionType) {
  if (type === 'opportunity') return { label: 'Opportunity', Icon: Briefcase, basePath: '/opportunities/' };
  if (type === 'resource') return { label: 'Resource', Icon: BookOpen, basePath: '/resources/' };
  return { label: 'Skill', Icon: Lightbulb, basePath: '/skills/' };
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

export const MySubmissionsPage: React.FC<MySubmissionsPageProps> = ({ onNavigate }) => {
  const { currentUser, getIdToken } = useAuth();
  const [submissions, setSubmissions] = useState<ContentSubmission[]>([]);
  const [legacyOpps, setLegacyOpps] = useState<Opportunity[]>([]);
  const [legacyResources, setLegacyResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | DisplayStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | ContentSubmissionType>('all');

  const loadSubmissions = async () => {
    if (!currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        setError('Your session expired. Please sign in again to view your submissions.');
        setLoading(false);
        return;
      }

      const [communityRes, opps, resources] = await Promise.all([
        listMySubmissions(token),
        OpportunitiesService.getUserSubmissions(currentUser.id, currentUser.email).catch(() => []),
        ResourcesService.getUserSubmissions(currentUser.id, currentUser.email).catch(() => [])
      ]);

      setSubmissions(communityRes.items || []);
      setLegacyOpps(opps);
      setLegacyResources(resources);
    } catch (err: any) {
      setError(err?.message || 'Could not load your submissions right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubmissions();
  }, [currentUser?.id]);

  const statusCounts = useMemo(() => {
    const counts: Record<DisplayStatus, number> = {
      pending: 0,
      under_review: 0,
      changes_requested: 0,
      resubmitted: 0,
      approved: 0,
      published: 0,
      rejected: 0
    };
    for (const s of submissions) {
      counts[getEffectiveStatus(s)] += 1;
    }
    return counts;
  }, [submissions]);

  const filtered = useMemo(() => {
    return submissions.filter((s) => {
      if (typeFilter !== 'all' && s.contentType !== typeFilter) return false;
      if (statusFilter !== 'all' && getEffectiveStatus(s) !== statusFilter) return false;
      return true;
    });
  }, [submissions, statusFilter, typeFilter]);

  if (!currentUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 font-sans">
        <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center mx-auto">
            <FileText className="w-7 h-7" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            My Submissions
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            Sign in to track the review status of opportunities, educational resources, and skills you have submitted — and edit submissions when corrections are requested.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                savePendingAuthRedirect('/my-submissions');
                onNavigate(buildAuthRedirectPath('login', '/my-submissions'));
              }}
              className="px-5 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                savePendingAuthRedirect('/submit-content');
                onNavigate(buildAuthRedirectPath('login', '/submit-content'));
              }}
              className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Submit Content
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
              My Submissions
            </h1>
            {statusCounts.changes_requested > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-xs font-bold tabular-nums">
                {statusCounts.changes_requested} need{statusCounts.changes_requested === 1 ? 's' : ''} action
              </span>
            )}
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Track review progress, respond to correction requests, and view your published contributions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={loading}
            onClick={loadSubmissions}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/submit-content')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 text-[#FCD116]" />
            <span>Submit Content</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#141B29] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'All', count: submissions.length },
            { id: 'pending', label: 'Pending Review', count: statusCounts.pending },
            { id: 'under_review', label: 'Under Review', count: statusCounts.under_review },
            { id: 'changes_requested', label: 'Correction Requested', count: statusCounts.changes_requested },
            { id: 'resubmitted', label: 'Resubmitted', count: statusCounts.resubmitted },
            { id: 'approved', label: 'Approved', count: statusCounts.approved },
            { id: 'published', label: 'Published', count: statusCounts.published },
            { id: 'rejected', label: 'Rejected', count: statusCounts.rejected }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                statusFilter === tab.id
                  ? 'bg-[#006B3F] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                  statusFilter === tab.id
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          {[
            { id: 'all', label: 'All Types' },
            { id: 'opportunity', label: 'Opportunities' },
            { id: 'resource', label: 'Resources' },
            { id: 'skill', label: 'Skills' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeFilter(t.id as any)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                typeFilter === t.id
                  ? 'bg-slate-900 dark:bg-emerald-950/70 text-white dark:text-emerald-300'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main List */}
      <div className="space-y-4">
        {loading ? (
          <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200 dark:border-slate-800 py-16 text-center space-y-3">
            <div className="w-8 h-8 border-3 border-[#006B3F] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">Loading your submissions...</p>
          </div>
        ) : error ? (
          <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-rose-200 dark:border-rose-900/60 p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{error}</p>
            <button
              type="button"
              onClick={loadSubmissions}
              className="px-4 py-2 rounded-xl bg-[#006B3F] text-white text-xs font-bold cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200 dark:border-slate-800 py-16 px-6 text-center space-y-3">
            <Inbox className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              {submissions.length === 0 ? 'No submissions yet' : 'No submissions match this filter'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {submissions.length === 0
                ? 'Share an opportunity, educational resource, or skill with the Opportunity Ghana community.'
                : 'Try selecting another status or content type tab.'}
            </p>
            {submissions.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigate('/submit-content')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-[#FCD116]" />
                <span>Submit Content</span>
              </button>
            )}
          </div>
        ) : (
          filtered.map((sub) => {
            const effStatus = getEffectiveStatus(sub);
            const badge = getStatusBadge(effStatus);
            const BadgeIcon = badge.icon;
            const typeMeta = getTypeMeta(sub.contentType);
            const TypeIcon = typeMeta.Icon;
            const instructions = sub.correctionInstructions || sub.adminNotes || '';
            const publishedUrl =
              sub.publishedEntitySlug && effStatus === 'published'
                ? `${typeMeta.basePath}${sub.publishedEntitySlug}`
                : undefined;

            return (
              <article
                key={sub.id}
                className={`bg-white dark:bg-[#141B29] rounded-3xl border p-5 sm:p-6 space-y-4 shadow-2xs transition-colors ${
                  effStatus === 'changes_requested'
                    ? 'border-blue-300 dark:border-blue-700 ring-1 ring-blue-100 dark:ring-blue-900/40'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold">
                        <TypeIcon className="w-3 h-3" />
                        <span>{typeMeta.label}</span>
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {sub.category}
                      </span>
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${badge.className}`}>
                        <BadgeIcon className="w-3 h-3" />
                        <span>{badge.label}</span>
                      </span>
                    </div>

                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white break-words">
                      {sub.title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span>Submitted: {formatDateTime(sub.submittedAt || sub.createdAt)}</span>
                      {sub.lastModifiedAt && (
                        <span>Last updated: {formatDateTime(sub.lastModifiedAt)}</span>
                      )}
                      {sub.resubmittedAt && (
                        <span>
                          Resubmitted: {formatDateTime(sub.resubmittedAt)}
                          {sub.resubmissionCount && sub.resubmissionCount > 1
                            ? ` (${sub.resubmissionCount} times)`
                            : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {effStatus === 'changes_requested' && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/my-submissions/${encodeURIComponent(sub.id)}/edit`)}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4 text-[#FCD116]" />
                        <span>Edit Submission</span>
                      </button>
                    )}

                    {publishedUrl && (
                      <button
                        type="button"
                        onClick={() => onNavigate(publishedUrl)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-[#006B3F] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <span>View Live</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Correction requested instructions */}
                {effStatus === 'changes_requested' && (
                  <div className="rounded-2xl border border-blue-200 dark:border-blue-800/70 bg-blue-50/80 dark:bg-blue-950/40 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-900 dark:text-blue-200">
                        <AlertCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Administrator&apos;s Correction Instructions</span>
                      </span>
                      {sub.correctionRequestedAt && (
                        <span className="text-[11px] font-medium text-blue-800 dark:text-blue-300">
                          Requested on {formatDateTime(sub.correctionRequestedAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-blue-950 dark:text-blue-100 whitespace-pre-line leading-relaxed">
                      {instructions || 'Please review your submission details and update any incomplete or inaccurate information.'}
                    </p>
                    {sub.correctionFields && sub.correctionFields.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[11px] font-semibold text-blue-900 dark:text-blue-300">
                          Fields flagged:
                        </span>
                        {sub.correctionFields.map((fieldKey) => (
                          <span
                            key={fieldKey}
                            className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 border border-amber-300 dark:border-amber-700 text-[11px] font-bold text-amber-900 dark:text-amber-200"
                          >
                            {getFieldLabel(sub.contentType, fieldKey)}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Resubmitted banner */}
                {effStatus === 'resubmitted' && (
                  <div className="rounded-2xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/70 dark:bg-teal-950/35 p-3.5 flex items-start gap-2.5 text-xs sm:text-sm text-teal-900 dark:text-teal-200">
                    <RotateCcw className="w-4 h-4 shrink-0 mt-0.5 text-teal-700 dark:text-teal-400" />
                    <span>Your corrected submission has been sent for another review.</span>
                  </div>
                )}

                {/* Rejection reason */}
                {effStatus === 'rejected' && sub.rejectionReason && (
                  <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/35 p-3.5 text-xs sm:text-sm text-rose-900 dark:text-rose-200">
                    <strong>Reason:</strong> {sub.rejectionReason}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Legacy Read-Only Records (if any exist for this account) */}
      {(legacyOpps.length > 0 || legacyResources.length > 0) && (
        <section className="pt-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            Earlier Submissions (Read-Only)
          </h2>
          <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {legacyOpps.map((opp) => (
              <div key={`legacy-opp-${opp.id}`} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">{opp.title}</span>
                  <span className="ml-2 text-slate-500 dark:text-slate-400">Opportunity • {opp.category}</span>
                </div>
                <span className="text-slate-600 dark:text-slate-300 capitalize font-semibold">
                  {(opp.submissionStatus || opp.status || 'pending').replace('_', ' ')}
                </span>
              </div>
            ))}
            {legacyResources.map((res) => (
              <div key={`legacy-res-${res.id}`} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-slate-900 dark:text-white">{res.title}</span>
                  <span className="ml-2 text-slate-500 dark:text-slate-400">Resource • {res.category}</span>
                </div>
                <span className="text-slate-600 dark:text-slate-300 capitalize font-semibold">
                  {(res.submissionStatus || res.status || 'pending').replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
