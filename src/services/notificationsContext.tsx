import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode
} from 'react';
import { UserNotification } from '../types/database';
import { useAuth } from './authContext';
import { NotificationsService } from './notificationsService';

interface NotificationsContextType {
  notifications: UserNotification[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  inAppEnabled: boolean;
  markAsRead: (notificationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  refresh: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextType | undefined>(undefined);

export const NotificationsProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentUser, firebaseUser, getIdToken } = useAuth();
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const inAppEnabled = currentUser?.notificationPreferences?.inAppSubmissionUpdates !== false;
  const activeUserId = currentUser?.id && firebaseUser?.uid === currentUser.id ? currentUser.id : null;

  useEffect(() => {
    // Unsubscribe and clear immediately when signed out or disabled
    if (!activeUserId || !inAppEnabled) {
      setNotifications([]);
      setLoading(false);
      setError(null);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    const unsubscribe = NotificationsService.subscribeToUserNotifications(
      activeUserId,
      (items) => {
        if (!isMounted) return;
        setNotifications(items);
        setLoading(false);
        setError(null);
      },
      (err) => {
        if (!isMounted) return;
        const msg = err?.message || '';
        const isPermDenied = msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient');
        if (isPermDenied) {
          setError('Notifications will appear automatically once Firestore rules for user_notifications are published.');
        } else {
          setError('Could not load notifications right now.');
        }
        setLoading(false);
      },
      100
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [activeUserId, inAppEnabled]);

  const unreadCount = useMemo(
    () => notifications.reduce((acc, item) => acc + (item.isRead ? 0 : 1), 0),
    [notifications]
  );

  const markAsRead = useCallback(
    async (notificationId: string) => {
      if (!activeUserId) return;
      const target = notifications.find((n) => n.notificationId === notificationId);
      if (!target || target.isRead) return;

      // Optimistic update
      setNotifications((prev) =>
        prev.map((n) => (n.notificationId === notificationId ? { ...n, isRead: true } : n))
      );

      try {
        const token = await getIdToken().catch(() => null);
        await NotificationsService.setReadState(notificationId, true, token);
      } catch (err) {
        // Revert optimistic update if write failed
        setNotifications((prev) =>
          prev.map((n) => (n.notificationId === notificationId ? { ...n, isRead: false } : n))
        );
        console.warn('[Notifications] Failed to mark notification as read:', err);
      }
    },
    [activeUserId, getIdToken, notifications]
  );

  const markAllAsRead = useCallback(async () => {
    if (!activeUserId) return;
    const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.notificationId);
    if (unreadIds.length === 0) return;

    const prevSnapshot = notifications;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));

    try {
      const token = await getIdToken().catch(() => null);
      await NotificationsService.markAllAsRead(unreadIds, token);
    } catch (err) {
      setNotifications(prevSnapshot);
      console.warn('[Notifications] Failed to mark all notifications as read:', err);
    }
  }, [activeUserId, getIdToken, notifications]);

  const refresh = useCallback(async () => {
    if (!activeUserId || !inAppEnabled) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      const items = await NotificationsService.fetchViaApi(token);
      setNotifications(items);
      setError(null);
    } catch (err: any) {
      console.warn('[Notifications] Refresh warning:', err?.message || err);
    }
  }, [activeUserId, inAppEnabled, getIdToken]);

  const value = useMemo<NotificationsContextType>(
    () => ({
      notifications,
      unreadCount,
      loading,
      error,
      inAppEnabled,
      markAsRead,
      markAllAsRead,
      refresh
    }),
    [notifications, unreadCount, loading, error, inAppEnabled, markAsRead, markAllAsRead, refresh]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
};

export const useNotifications = () => {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationsProvider');
  }
  return ctx;
};
