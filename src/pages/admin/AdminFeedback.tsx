import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  Search,
  RotateCw,
  Trash2,
  Eye,
  X,
  CheckCircle2,
  AlertCircle,
  Clock,
  Inbox,
  Save,
  Loader2
} from 'lucide-react';
import { useAuth } from '../../services/authContext';
import type { FeedbackMetrics, FeedbackStatus, UserFeedback } from '../../types/database';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUS_OPTIONS,
  FeedbackService
} from '../../services/feedbackService';

function getStatusBadgeClasses(status: FeedbackStatus): string {
  switch (status) {
    case 'new':
      return 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70';
    case 'under_review':
      return 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800/70';
    case 'resolved':
      return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70';
    case 'closed':
    default:
      return 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700';
  }
}

function getStatusLabel(status: FeedbackStatus): string {
  return FEEDBACK_STATUS_OPTIONS.find((opt) => opt.value === status)?.label || status;
}

export const AdminFeedback: React.FC<{ onNavigate: (path: string) => void }> = () => {
  const { getIdToken } = useAuth();

  const [items, setItems] = useState<UserFeedback[]>([]);
  const [metrics, setMetrics] = useState<FeedbackMetrics>({
    total: 0,
    new: 0,
    under_review: 0,
    resolved: 0,
    closed: 0
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Detail modal state
  const [selected, setSelected] = useState<UserFeedback | null>(null);
  const [draftStatus, setDraftStatus] = useState<FeedbackStatus>('new');
  const [draftNotes, setDraftNotes] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchFeedback = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const token = await getIdToken();
        if (!token) {
          throw new Error('Administrator authentication token unavailable. Please refresh your session.');
        }
        const data = await FeedbackService.listAdminFeedback(
          {
            category: categoryFilter,
            status: statusFilter,
            search: searchTerm
          },
          token
        );
        setItems(data.items);
        setMetrics(data.metrics);
      } catch (err: any) {
        setError(err?.message || 'Unable to load user feedback submissions.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getIdToken, categoryFilter, statusFilter, searchTerm]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchFeedback(false);
    }, searchTerm ? 250 : 0);
    return () => clearTimeout(timer);
  }, [fetchFeedback, searchTerm]);

  const openDetail = (item: UserFeedback) => {
    setSelected(item);
    setDraftStatus(item.status);
    setDraftNotes(item.adminNotes || '');
    setConfirmDeleteId(null);
    setSuccessNotice(null);
    setError(null);
  };

  const handleSaveDetail = async () => {
    if (!selected || savingUpdate) return;
    setSavingUpdate(true);
    setError(null);
    setSuccessNotice(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired. Please sign in again.');
      const updated = await FeedbackService.updateAdminFeedback(
        selected.id,
        { status: draftStatus, adminNotes: draftNotes },
        token
      );
      if (updated) {
        setSelected(updated);
      } else {
        setSelected({ ...selected, status: draftStatus, adminNotes: draftNotes });
      }
      setSuccessNotice('Feedback status and admin notes saved.');
      await fetchFeedback(true);
    } catch (err: any) {
      setError(err?.message || 'Could not save changes to this feedback submission.');
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setError(null);
    setSuccessNotice(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired. Please sign in again.');
      await FeedbackService.deleteAdminFeedback(id, token);
      setConfirmDeleteId(null);
      if (selected?.id === id) setSelected(null);
      setSuccessNotice('Feedback submission deleted.');
      await fetchFeedback(true);
    } catch (err: any) {
      setError(err?.message || 'Could not delete feedback submission.');
    } finally {
      setDeletingId(null);
    }
  };

  const summaryCards = [
    {
      label: 'Total Submissions',
      value: metrics.total,
      icon: MessageSquare,
      accent: 'text-slate-900 dark:text-white',
      iconBg: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
    },
    {
      label: 'New Submissions',
      value: metrics.new,
      icon: Inbox,
      accent: 'text-amber-700 dark:text-amber-400',
      iconBg: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
    },
    {
      label: 'Under Review',
      value: metrics.under_review,
      icon: Clock,
      accent: 'text-blue-700 dark:text-blue-400',
      iconBg: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'
    },
    {
      label: 'Resolved',
      value: metrics.resolved,
      icon: CheckCircle2,
      accent: 'text-[#006B3F] dark:text-emerald-400',
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 text-[#006B3F] dark:text-emerald-400'
    }
  ];

  return (
    <div className="space-y-6">
      {/* Page Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            User Feedback
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Review visitor experiences, improvement suggestions, and reported website issues.
          </p>
        </div>
        <button
          type="button"
          onClick={() => fetchFeedback(true)}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-60 shrink-0"
        >
          <RotateCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Notices */}
      {successNotice && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successNotice}</span>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white dark:bg-[#141B29] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3"
            >
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {card.label}
                </p>
                <p className={`text-2xl font-bold mt-1 tabular-nums ${card.accent}`}>
                  {card.value}
                </p>
              </div>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Search & Filters */}
      <div className="bg-white dark:bg-[#141B29] rounded-2xl border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by subject, message, or email..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-[#0F141F] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-[#141B29] focus:border-[#006B3F] outline-hidden"
          />
        </div>
        <div className="md:col-span-3">
          <select
            aria-label="Filter by feedback category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0F141F] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:border-[#006B3F] outline-hidden"
          >
            <option value="all">All Categories</option>
            {FEEDBACK_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            aria-label="Filter by feedback status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0F141F] border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:border-[#006B3F] outline-hidden"
          >
            <option value="all">All Statuses</option>
            {FEEDBACK_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Submissions Table */}
      <div className="bg-white dark:bg-[#141B29] rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center space-y-2">
            <Loader2 className="w-7 h-7 animate-spin text-[#006B3F] dark:text-emerald-400 mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">Loading feedback submissions...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <MessageSquare className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" />
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
              No feedback submissions found
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {searchTerm || categoryFilter !== 'all' || statusFilter !== 'all'
                ? 'Try clearing your search or filters to view all submissions.'
                : 'When visitors submit feedback or report issues, they will appear here.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0F141F]/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(item.createdAt).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric'
                      })}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-semibold text-slate-700 dark:text-slate-200">
                      {item.category}
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <button
                        type="button"
                        onClick={() => openDetail(item)}
                        className="text-left font-bold text-slate-900 dark:text-white hover:text-[#006B3F] dark:hover:text-emerald-400 line-clamp-1 cursor-pointer"
                      >
                        {item.subject}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
                      {item.email || <span className="text-slate-400 italic">Guest (no email)</span>}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClasses(
                          item.status
                        )}`}
                      >
                        {getStatusLabel(item.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openDetail(item)}
                          aria-label={`View feedback ${item.subject}`}
                          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 hover:text-[#006B3F] dark:hover:text-emerald-400 transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(item.id)}
                              disabled={deletingId === item.id}
                              className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {deletingId === item.id ? '...' : 'Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete feedback ${item.subject}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Submission Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setSelected(null)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-feedback-detail-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-[#0F141F]/80">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadgeClasses(
                      selected.status
                    )}`}
                  >
                    {getStatusLabel(selected.status)}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {selected.category}
                  </span>
                </div>
                <h2
                  id="admin-feedback-detail-title"
                  className="text-lg font-bold text-slate-900 dark:text-white leading-snug"
                >
                  {selected.subject}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close submission detail"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                <div>
                  <span className="text-slate-400 block">Submitted</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {new Date(selected.createdAt).toLocaleString('en-GB')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Email</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200 break-all">
                    {selected.email || 'Not provided (Guest)'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Page / Feature Affected</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selected.affectedPage || 'Not specified'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Account</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {selected.userId ? `Signed-in (${selected.userId.slice(0, 8)}…)` : 'Guest visitor'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Full Message
                </h3>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {selected.message}
                </div>
              </div>

              {/* Management Controls */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
                <div className="space-y-1">
                  <label
                    htmlFor="admin-feedback-status"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    Update Status
                  </label>
                  <select
                    id="admin-feedback-status"
                    value={draftStatus}
                    onChange={(e) => setDraftStatus(e.target.value as FeedbackStatus)}
                    className="w-full sm:w-64 px-3 py-2 bg-slate-50 dark:bg-[#0F141F] border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-900 dark:text-white focus:border-[#006B3F] outline-hidden"
                  >
                    {FEEDBACK_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="admin-feedback-notes"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    Internal Admin Notes
                  </label>
                  <textarea
                    id="admin-feedback-notes"
                    rows={3}
                    maxLength={2000}
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    placeholder="Add internal investigation notes, resolution steps, or follow-up details..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F141F] border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:bg-white dark:focus:bg-[#141B29] focus:border-[#006B3F] outline-hidden leading-relaxed"
                  />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F141F]/80 flex flex-wrap items-center justify-between gap-3">
              {confirmDeleteId === selected.id ? (
                <div className="inline-flex items-center gap-2">
                  <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    Permanently delete?
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDelete(selected.id)}
                    disabled={deletingId === selected.id}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {deletingId === selected.id ? 'Deleting...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selected.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSaveDetail}
                  disabled={savingUpdate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005632] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingUpdate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{savingUpdate ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
