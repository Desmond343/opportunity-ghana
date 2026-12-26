import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BookOpen,
  Briefcase,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Inbox,
  Lightbulb,
  RotateCcw,
  Settings,
  Sparkles,
  XCircle
} from 'lucide-react';
import { useAuth } from '../services/authContext';
import { useNotifications } from '../services/notificationsContext';
import { formatNotificationDateTime } from '../services/notificationsService';
import {
  ContentSubmissionType,
  SubmissionNotificationType,
  UserNotification
} from '../types/database';

interface NotificationsPageProps {
  onNavigate: (path: string) => void;
}

function getTypeMeta(type: SubmissionNotificationType) {
  switch (type) {
    case 'received':
      return {
        label: 'Received',
        icon: Inbox,
        boxClass: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300',
        pillClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
      };
    case 'under_review':
      return {
        label: 'Under Review',
        icon: Clock,
        boxClass: 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/70 text-amber-600 dark:text-amber-400',
        pillClass: 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70'
      };
    case 'approved':
      return {
        label: 'Approved',
        icon: CheckCircle2,
        boxClass: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-[#006B3F] dark:text-emerald-400',
        pillClass: 'bg-emerald-50 text-[#006B3F] border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
      };
    case 'published':
      return {
        label: 'Published',
        icon: Sparkles,
        boxClass: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70 text-[#006B3F] dark:text-emerald-400',
        pillClass: 'bg-emerald-100 text-[#006B3F] border border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800'
      };
    case 'rejected':
      return {
        label: 'Not Approved',
        icon: XCircle,
        boxClass: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/70 text-rose-600 dark:text-rose-400',
        pillClass: 'bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900/60'
      };
    case 'correction_requested':
      return {
        label: 'Corrections Requested',
        icon: AlertCircle,
        boxClass: 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800/70 text-blue-600 dark:text-blue-400',
        pillClass: 'bg-blue-50 text-blue-800 border border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70'
      };
    case 'resubmitted':
      return {
        label: 'Resubmitted',
        icon: RotateCcw,
        boxClass: 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800/70 text-teal-700 dark:text-teal-400',
        pillClass: 'bg-teal-50 text-teal-800 border border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/70'
      };
  }
}

function getCategoryMeta(type: ContentSubmissionType) {
  if (type === 'opportunity') return { label: 'Opportunity', Icon: Briefcase };
  if (type === 'resource') return { label: 'Resource', Icon: BookOpen };
  return { label: 'Skill', Icon: Lightbulb };
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({ onNavigate }) => {
  const { currentUser } = useAuth();
  const { notifications, unreadCount, loading, error, inAppEnabled, markAsRead, markAllAsRead } =
    useNotifications();

  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | ContentSubmissionType>('all');

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (readFilter === 'unread' && n.isRead) return false;
      if (readFilter === 'read' && !n.isRead) return false;
      if (typeFilter !== 'all' && n.submissionType !== typeFilter) return false;
      return true;
    });
  }, [notifications, readFilter, typeFilter]);

  const handleOpenAction = async (item: UserNotification) => {
    if (!item.isRead) {
      await markAsRead(item.notificationId);
    }
    if (item.actionUrl) {
      onNavigate(item.actionUrl);
    }
  };

  if (!currentUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center mx-auto">
            <Bell className="w-7 h-7" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            Submission Notifications
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
            Sign in to view real-time updates whenever Opportunity Ghana reviews, approves, requests corrections, or publishes content you submit.
          </p>
          <div className="pt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="px-5 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/submit-content')}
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
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onNavigate('/profile')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#006B3F] dark:text-slate-400 dark:hover:text-emerald-400 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Profile</span>
          </button>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
              Notifications
            </h1>
            {unreadCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#CE1126] text-white text-xs font-bold tabular-nums">
                {unreadCount} unread
              </span>
            )}
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Real-time status updates for opportunities, resources, and skills you have submitted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markAllAsRead()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark All as Read</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('/profile#notification-preferences')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B29] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>Preferences</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-[#141B29] rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `All (${notifications.length})` },
            { id: 'unread', label: `Unread (${unreadCount})` },
            { id: 'read', label: `Read (${notifications.length - unreadCount})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReadFilter(tab.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                readFilter === tab.id
                  ? 'bg-[#006B3F] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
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

      {/* Disabled notice */}
      {!inAppEnabled && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>In-app submission notifications are currently disabled in your account settings.</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/profile#notification-preferences')}
            className="font-bold underline cursor-pointer"
          >
            Update Preferences
          </button>
        </div>
      )}

      {/* List */}
      <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs">
        {loading ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-8 h-8 border-3 border-[#006B3F] border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">Loading your notifications...</p>
          </div>
        ) : error ? (
          <div className="py-14 px-6 text-center space-y-2">
            <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{error}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-3">
            <Inbox className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              {notifications.length === 0 ? 'No notifications yet' : 'No matching notifications'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {notifications.length === 0
                ? 'Submit an opportunity, educational resource, or skill while signed in to receive automatic updates here.'
                : 'Try switching your filter tabs to view other notification updates.'}
            </p>
            {notifications.length === 0 && (
              <button
                type="button"
                onClick={() => onNavigate('/submit-content')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Submit Content
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((item) => {
              const meta = getTypeMeta(item.notificationType);
              const TypeIcon = meta.icon;
              const catMeta = getCategoryMeta(item.submissionType);
              const CatIcon = catMeta.Icon;

              return (
                <article
                  key={item.notificationId}
                  className={`p-5 sm:p-6 flex flex-col sm:flex-row gap-4 transition-colors ${
                    item.isRead
                      ? 'bg-white dark:bg-[#141B29]'
                      : 'bg-emerald-50/45 dark:bg-emerald-950/20 border-l-4 border-l-[#006B3F]'
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${meta.boxClass}`}
                  >
                    <TypeIcon className="w-5 h-5" />
                  </div>

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                            {item.title}
                          </h2>
                          {!item.isRead && (
                            <span className="px-1.5 py-0.5 rounded bg-[#006B3F] text-white text-[10px] font-bold uppercase tracking-wide">
                              New
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${meta.pillClass}`}>
                            {meta.label}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-[10px]">
                            <CatIcon className="w-3 h-3" />
                            <span>
                              {catMeta.label}
                              {item.submissionCategory ? ` • ${item.submissionCategory}` : ''}
                            </span>
                          </span>
                          <span>•</span>
                          <span>{formatNotificationDateTime(item.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {item.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {item.actionUrl && (
                        <button
                          type="button"
                          onClick={() => handleOpenAction(item)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                            item.notificationType === 'correction_requested'
                              ? 'bg-[#006B3F] hover:bg-[#005530] text-white'
                              : 'bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-[#006B3F] dark:text-emerald-300'
                          }`}
                        >
                          <span>
                            {item.notificationType === 'correction_requested'
                              ? 'Edit Submission'
                              : item.notificationType === 'published' ||
                                (item.notificationType === 'approved' &&
                                  item.actionUrl.startsWith('/') &&
                                  !item.actionUrl.startsWith('/profile') &&
                                  !item.actionUrl.startsWith('/my-submissions'))
                              ? 'View Published Content'
                              : 'View Submission'}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {!item.isRead && (
                        <button
                          type="button"
                          onClick={() => markAsRead(item.notificationId)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Mark as Read</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
