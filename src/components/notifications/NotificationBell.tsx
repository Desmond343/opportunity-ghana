import React, { useState, useRef, useEffect } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  ChevronRight,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Sparkles,
  Inbox,
  Briefcase,
  BookOpen,
  Lightbulb,
  RotateCcw
} from 'lucide-react';
import { useAuth } from '../../services/authContext';
import { useNotifications } from '../../services/notificationsContext';
import { formatNotificationDateTime } from '../../services/notificationsService';
import { UserNotification, SubmissionNotificationType, ContentSubmissionType } from '../../types/database';

interface NotificationBellProps {
  onNavigate: (path: string) => void;
  compact?: boolean;
}

function getNotificationIcon(type: SubmissionNotificationType) {
  switch (type) {
    case 'received':
      return <Inbox className="w-4 h-4 text-slate-600 dark:text-slate-300" />;
    case 'under_review':
      return <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
    case 'approved':
      return <CheckCircle2 className="w-4 h-4 text-[#006B3F] dark:text-emerald-400" />;
    case 'published':
      return <Sparkles className="w-4 h-4 text-[#006B3F] dark:text-emerald-400" />;
    case 'rejected':
      return <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />;
    case 'correction_requested':
      return <AlertCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
    case 'resubmitted':
      return <RotateCcw className="w-4 h-4 text-teal-600 dark:text-teal-400" />;
  }
}

function getIconWrapperClasses(type: SubmissionNotificationType) {
  switch (type) {
    case 'approved':
    case 'published':
      return 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70';
    case 'under_review':
      return 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/70';
    case 'rejected':
      return 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/70';
    case 'correction_requested':
      return 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800/70';
    case 'resubmitted':
      return 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800/70';
    default:
      return 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700';
  }
}

function getCategoryLabel(type: ContentSubmissionType) {
  if (type === 'opportunity') return 'Opportunity';
  if (type === 'resource') return 'Resource';
  return 'Skill';
}

function getCategoryIcon(type: ContentSubmissionType) {
  if (type === 'opportunity') return <Briefcase className="w-2.5 h-2.5" />;
  if (type === 'resource') return <BookOpen className="w-2.5 h-2.5" />;
  return <Lightbulb className="w-2.5 h-2.5" />;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ onNavigate, compact = false }) => {
  const { currentUser } = useAuth();
  const { notifications, unreadCount, loading, error, inAppEnabled, markAsRead, markAllAsRead } =
    useNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleOpenItem = async (item: UserNotification) => {
    if (!item.isRead) {
      await markAsRead(item.notificationId);
    }
    setOpen(false);
    if (item.actionUrl) {
      onNavigate(item.actionUrl);
    } else {
      onNavigate('/notifications');
    }
  };

  const recentItems = notifications.slice(0, 8);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-expanded={open}
        title="Submission Notifications"
        className={`relative flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
          compact ? 'min-w-[40px] min-h-[40px]' : 'min-w-[40px] min-h-[40px]'
        } ${
          open
            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-[#006B3F] dark:text-emerald-300'
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span
            data-testid="unread-notification-badge"
            className={`absolute flex items-center justify-center bg-[#CE1126] text-white font-bold rounded-full tabular-nums shadow-xs ${
              compact
                ? 'top-1 right-0.5 min-w-[15px] h-[15px] px-1 text-[9px]'
                : 'top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 text-[10px]'
            }`}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications panel"
          className="fixed inset-x-3 top-14 sm:inset-x-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-[390px] bg-white dark:bg-[#141B29] rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 overflow-hidden z-50 font-sans"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/50">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-[#006B3F] dark:text-emerald-300 tabular-nums">
                  {unreadCount} unread
                </span>
              )}
            </div>

            {currentUser && unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllAsRead()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#006B3F] dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark All as Read</span>
              </button>
            )}
          </div>

          {/* Body */}
          <div className="max-h-[65vh] sm:max-h-[380px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {!currentUser ? (
              <div className="px-5 py-8 text-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <Bell className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Sign in to track your submissions
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Receive real-time updates whenever our editorial team reviews, approves, or publishes content you submit.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onNavigate('/login');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            ) : !inAppEnabled ? (
              <div className="px-5 py-8 text-center space-y-2">
                <Bell className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  In-app notifications are turned off
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Re-enable submission updates anytime in your profile settings.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onNavigate('/profile#notification-preferences');
                  }}
                  className="text-xs font-semibold text-[#006B3F] dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Manage Notification Preferences
                </button>
              </div>
            ) : loading ? (
              <div className="px-5 py-10 text-center space-y-2">
                <div className="w-6 h-6 border-2 border-[#006B3F] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400">Loading notifications...</p>
              </div>
            ) : error ? (
              <div className="px-5 py-6 text-center space-y-1.5">
                <AlertCircle className="w-6 h-6 text-amber-500 mx-auto" />
                <p className="text-xs text-slate-600 dark:text-slate-300">{error}</p>
              </div>
            ) : recentItems.length === 0 ? (
              <div className="px-5 py-8 text-center space-y-1.5">
                <Inbox className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No notifications yet
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[260px] mx-auto">
                  When you submit an opportunity, resource, or skill, status updates will appear here automatically.
                </p>
              </div>
            ) : (
              recentItems.map((item) => (
                <div
                  key={item.notificationId}
                  className={`px-4 py-3 transition-colors flex gap-3 items-start ${
                    item.isRead
                      ? 'bg-white dark:bg-[#141B29] hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      : 'bg-emerald-50/50 dark:bg-emerald-950/25 hover:bg-emerald-50/80 dark:hover:bg-emerald-950/40'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${getIconWrapperClasses(
                      item.notificationType
                    )}`}
                  >
                    {getNotificationIcon(item.notificationType)}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <button
                      type="button"
                      onClick={() => handleOpenItem(item)}
                      className="text-left w-full cursor-pointer group"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            item.isRead
                              ? 'font-semibold text-slate-800 dark:text-slate-200'
                              : 'font-bold text-slate-900 dark:text-white'
                          } group-hover:text-[#006B3F] dark:group-hover:text-emerald-400`}
                        >
                          {item.title}
                        </p>
                        {!item.isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-[#006B3F] dark:bg-emerald-400 shrink-0 mt-1"
                            aria-label="Unread"
                          />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 mt-0.5 whitespace-pre-line">
                        {item.message}
                      </p>
                    </button>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold text-slate-600 dark:text-slate-300">
                          {getCategoryIcon(item.submissionType)}
                          <span>{getCategoryLabel(item.submissionType)}</span>
                        </span>
                        <span>•</span>
                        <span>{formatNotificationDateTime(item.createdAt)}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        {item.notificationType === 'correction_requested' && item.actionUrl && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenItem(item);
                            }}
                            className="inline-flex items-center px-2 py-0.5 rounded bg-[#006B3F] hover:bg-[#005530] text-white text-[10px] font-bold cursor-pointer"
                          >
                            Edit Submission
                          </button>
                        )}
                        {!item.isRead && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              markAsRead(item.notificationId);
                            }}
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#006B3F] dark:text-emerald-400 hover:underline cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Mark as Read</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onNavigate('/notifications');
              }}
              className="w-full inline-flex items-center justify-center gap-1 text-xs font-bold text-[#006B3F] dark:text-emerald-400 hover:underline py-1 cursor-pointer"
            >
              <span>View All Notifications</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
