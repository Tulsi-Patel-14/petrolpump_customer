import { Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import messaging, { FirebaseMessagingTypes } from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, EventType } from '@notifee/react-native';
import { fetchWithAuth } from './apiClient';
import { navigateFromNotification } from '../navigation/navigationRef';

const STORED_FCM_TOKEN_KEY = '@customer_fcm_token';
const ANDROID_CHANNEL_ID = 'fuelpoint_customer_default';
const CUSTOMER_SUPPORTED_ACTIONS = new Set([
  'VIEW_TRANSACTION',
  'VIEW_INVOICE',
  'VIEW_DETAILS',
  'OPEN_LINK',
  'ACKNOWLEDGE',
]);

export interface CustomerNotificationAction {
  id: 'VIEW_TRANSACTION' | 'VIEW_INVOICE' | 'VIEW_DETAILS' | 'OPEN_LINK' | 'ACKNOWLEDGE';
  label: string;
  actionType: 'VIEW_TRANSACTION' | 'VIEW_INVOICE' | 'VIEW_DETAILS' | 'OPEN_LINK' | 'ACKNOWLEDGE';
}

export interface CustomerNotification {
  id: string;
  userId?: string | null;
  type: string;
  title: string;
  message: string;
  read: boolean;
  data?: Record<string, any> | null;
  actionType?: string | null;
  actions?: CustomerNotificationAction[] | null;
  actionStatus?: string | null;
  actedAt?: string | null;
  createdAt: string;
}

export interface RegisteredDevice {
  id: string;
  platform: 'ANDROID' | 'IOS' | 'WEB';
  appType: 'CUSTOMER' | 'WORKER' | 'ADMIN';
  deviceInfo?: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

const getPlatform = (): 'ANDROID' | 'IOS' => (Platform.OS === 'ios' ? 'IOS' : 'ANDROID');
const getDeviceInfo = (): string => `${Platform.OS} ${Platform.Version}`;

export const ensureCustomerNotificationChannel = async (): Promise<string> => {
  return notifee.createChannel({
    id: ANDROID_CHANNEL_ID,
    name: 'FuelPoint Alerts',
    importance: AndroidImportance.HIGH,
    sound: 'default',
  });
};

export const requestCustomerNotificationPermission = async (): Promise<boolean> => {
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        return false;
      }
    }

    const authStatus = await messaging().requestPermission();
    return (
      authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
      authStatus === messaging.AuthorizationStatus.PROVISIONAL
    );
  } catch (err) {
    console.warn('[CustomerPush] Permission request failed:', err);
    return false;
  }
};

export const registerCustomerDeviceToken = async (): Promise<string | null> => {
  try {
    await ensureCustomerNotificationChannel();
    await requestCustomerNotificationPermission();

    if (Platform.OS === 'ios' && !messaging().isDeviceRegisteredForRemoteMessages) {
      await messaging().registerDeviceForRemoteMessages();
    }

    const token = await messaging().getToken();
    if (!token) return null;

    await fetchWithAuth('/notifications/tokens', {
      method: 'POST',
      body: JSON.stringify({
        token,
        platform: getPlatform(),
        deviceInfo: getDeviceInfo(),
      }),
    });

    await AsyncStorage.setItem(STORED_FCM_TOKEN_KEY, token);
    return token;
  } catch (err) {
    console.warn('[CustomerPush] Token registration failed:', err);
    return null;
  }
};

export const refreshCustomerDeviceToken = async (newToken: string): Promise<void> => {
  try {
    const oldToken = (await AsyncStorage.getItem(STORED_FCM_TOKEN_KEY)) || undefined;
    await fetchWithAuth('/notifications/tokens', {
      method: 'PUT',
      body: JSON.stringify({
        oldToken,
        newToken,
        platform: getPlatform(),
        deviceInfo: getDeviceInfo(),
      }),
    });
    await AsyncStorage.setItem(STORED_FCM_TOKEN_KEY, newToken);
  } catch (err) {
    console.warn('[CustomerPush] Token refresh sync failed:', err);
  }
};

export const unregisterCustomerDeviceToken = async (): Promise<void> => {
  try {
    let token = await AsyncStorage.getItem(STORED_FCM_TOKEN_KEY);
    if (!token) {
      token = await messaging().getToken().catch(() => null);
    }

    if (token) {
      await fetchWithAuth('/notifications/tokens', {
        method: 'DELETE',
        body: JSON.stringify({ token }),
      }).catch((err) => {
        console.warn('[CustomerPush] Backend token unregister failed:', err);
      });
    }

    await AsyncStorage.removeItem(STORED_FCM_TOKEN_KEY);
  } catch (err) {
    console.warn('[CustomerPush] Token unregister error:', err);
  }
};

export const getCustomerRegisteredDevices = async (): Promise<RegisteredDevice[]> => {
  const res = await fetchWithAuth('/notifications/devices');
  return Array.isArray(res?.data) ? res.data : [];
};

const parseAndroidActions = (data?: Record<string, any>) => {
  if (!data?.actions) return undefined;
  let parsed: any = data.actions;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return undefined;
    }
  }
  if (!Array.isArray(parsed)) return undefined;

  const actions = parsed
    .filter((item) => item && CUSTOMER_SUPPORTED_ACTIONS.has(String(item.actionType || item.id).toUpperCase()))
    .slice(0, 3)
    .map((item) => {
      const id = String(item.actionType || item.id).toUpperCase();
      return {
        title: String(item.label || id),
        pressAction: { id, launchActivity: 'default' },
      };
    });

  return actions.length > 0 ? actions : undefined;
};

export const displayForegroundNotification = async (
  remoteMessage: FirebaseMessagingTypes.RemoteMessage,
): Promise<void> => {
  const title =
    remoteMessage.notification?.title ||
    (typeof remoteMessage.data?.title === 'string' ? remoteMessage.data.title : 'FuelPoint');
  const body =
    remoteMessage.notification?.body ||
    (typeof remoteMessage.data?.message === 'string' ? remoteMessage.data.message : '');

  if (!title && !body) return;

  const channelId = await ensureCustomerNotificationChannel();
  const androidActions = parseAndroidActions(remoteMessage.data as Record<string, any> | undefined);

  await notifee.displayNotification({
    id: remoteMessage.messageId || undefined,
    title,
    body,
    data: remoteMessage.data as Record<string, string> | undefined,
    android: {
      channelId,
      smallIcon: 'ic_notification_petrolpump',
      color: '#0B96CD',
      importance: AndroidImportance.HIGH,
      pressAction: { id: 'default' },
      ...(androidActions ? { actions: androidActions } : {}),
    },
  });
};

export const executeCustomerNotificationAction = async (
  notificationId: string,
  actionId: string,
): Promise<void> => {
  try {
    await fetchWithAuth(`/notifications/${notificationId}/action`, {
      method: 'POST',
      body: JSON.stringify({ actionId }),
    });
  } catch (err) {
    console.warn('[CustomerPush] Action report skipped:', err);
  }
};

export const handleCustomerNotificationInteraction = (
  data?: Record<string, any> | null,
  actionId?: string,
) => {
  const notificationId = typeof data?.notificationId === 'string' ? data.notificationId : undefined;
  const resolvedAction =
    actionId && actionId !== 'default'
      ? actionId.toUpperCase()
      : typeof data?.actionType === 'string' && data.actionType
        ? data.actionType.toUpperCase()
        : undefined;

  if (notificationId && resolvedAction && CUSTOMER_SUPPORTED_ACTIONS.has(resolvedAction)) {
    void executeCustomerNotificationAction(notificationId, resolvedAction);
  }
  if (resolvedAction === 'OPEN_DOWNLOADED_RECEIPT') {
    if (Platform.OS === 'android') {
      const target = data?.fileUri || data?.filePath;
      if (typeof target === 'string' && NativeModules.ReceiptFileModule?.openPdf) {
        void NativeModules.ReceiptFileModule.openPdf(target).catch(() => {});
      }
    } else if (typeof data?.filePath === 'string') {
      const fileUrl = data.filePath.startsWith('file://')
        ? data.filePath
        : `file://${data.filePath}`;
      Linking.openURL(fileUrl).catch(() => {});
    }
    return;
  }
  if (resolvedAction === 'ACKNOWLEDGE') {
    return;
  }
  if (resolvedAction === 'OPEN_LINK' && typeof data?.linkUrl === 'string' && data.linkUrl.trim()) {
    const raw = data.linkUrl.trim();
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    Linking.openURL(url).catch(() => {});
    return;
  }
  navigateFromNotification(data, resolvedAction);
};

export const startCustomerPushListeners = (onIncomingNotification?: () => void): (() => void) => {
  const unsubMessage = messaging().onMessage(async (remoteMessage) => {
    try {
      await displayForegroundNotification(remoteMessage);
      onIncomingNotification?.();
    } catch (err) {
      console.warn('[CustomerPush] Foreground display error:', err);
    }
  });

  const unsubTokenRefresh = messaging().onTokenRefresh((newToken) => {
    void refreshCustomerDeviceToken(newToken);
  });

  const unsubOpenedApp = messaging().onNotificationOpenedApp((remoteMessage) => {
    handleCustomerNotificationInteraction(remoteMessage.data);
  });

  const unsubNotifeeForeground = notifee.onForegroundEvent(({ type, detail }) => {
    if (type === EventType.PRESS || type === EventType.ACTION_PRESS) {
      handleCustomerNotificationInteraction(
        detail.notification?.data as Record<string, any> | undefined,
        detail.pressAction?.id,
      );
      if (detail.notification?.id) {
        void notifee.cancelNotification(detail.notification.id);
      }
      onIncomingNotification?.();
    }
  });

  messaging()
    .getInitialNotification()
    .then((initialMessage) => {
      if (initialMessage) {
        handleCustomerNotificationInteraction(initialMessage.data);
      }
    })
    .catch((err) => console.warn('[CustomerPush] getInitialNotification failed:', err));

  notifee
    .getInitialNotification()
    .then((initial) => {
      if (initial?.notification) {
        handleCustomerNotificationInteraction(
          initial.notification.data as Record<string, any> | undefined,
          initial.pressAction?.id,
        );
      }
    })
    .catch((err) => console.warn('[CustomerPush] notifee.getInitialNotification failed:', err));

  return () => {
    unsubMessage();
    unsubTokenRefresh();
    unsubOpenedApp();
    unsubNotifeeForeground();
  };
};

export const fetchCustomerNotifications = async (): Promise<CustomerNotification[]> => {
  const res = await fetchWithAuth('/notifications');
  return Array.isArray(res?.data) ? res.data : [];
};

export const markCustomerNotificationRead = async (id: string): Promise<void> => {
  await fetchWithAuth(`/notifications/${id}/read`, { method: 'PATCH' });
};

export const markAllCustomerNotificationsRead = async (): Promise<void> => {
  await fetchWithAuth('/notifications/mark-all-read', { method: 'POST' });
};
