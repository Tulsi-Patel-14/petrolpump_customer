import { create } from 'zustand';
import {
  CustomerNotification,
  fetchCustomerNotifications,
  markAllCustomerNotificationsRead,
  markCustomerNotificationRead,
} from '../services/notificationService';

interface NotificationState {
  notifications: CustomerNotification[];
  unreadCount: number;
  loading: boolean;
  loadNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  reset: () => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  loading: false,

  loadNotifications: async () => {
    set({ loading: true });
    try {
      const list = await fetchCustomerNotifications();
      set({
        notifications: list,
        unreadCount: list.filter((n) => !n.read).length,
      });
    } catch (err) {
      console.warn('[CustomerNotifications] Load failed:', err);
    } finally {
      set({ loading: false });
    }
  },

  markAsRead: async (id: string) => {
    const prev = get().notifications;
    const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
    set({ notifications: next, unreadCount: next.filter((n) => !n.read).length });
    try {
      await markCustomerNotificationRead(id);
    } catch (err) {
      console.warn('[CustomerNotifications] Mark read failed:', err);
      set({ notifications: prev, unreadCount: prev.filter((n) => !n.read).length });
    }
  },

  markAllAsRead: async () => {
    const prev = get().notifications;
    const next = prev.map((n) => ({ ...n, read: true }));
    set({ notifications: next, unreadCount: 0 });
    try {
      await markAllCustomerNotificationsRead();
    } catch (err) {
      console.warn('[CustomerNotifications] Mark all read failed:', err);
      set({ notifications: prev, unreadCount: prev.filter((n) => !n.read).length });
    }
  },

  reset: () => set({ notifications: [], unreadCount: 0, loading: false }),
}));

