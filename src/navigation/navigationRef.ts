import { createNavigationContainerRef } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef<any>();

let pendingNav: { data?: Record<string, any> | null; actionId?: string } | null = null;

export const navigateFromNotification = (
  data?: Record<string, any> | null,
  actionId?: string,
) => {
  const rootRouteNames: string[] = navigationRef.isReady()
    ? navigationRef.getRootState()?.routeNames ?? []
    : [];
  if (!navigationRef.isReady() || !rootRouteNames.includes('MainTabs')) {
    pendingNav = { data: data ?? {}, actionId };
    return;
  }

  pendingNav = null;
  const resolvedAction = (actionId && actionId !== 'default' ? actionId : data?.actionType || '')
    .toString()
    .toUpperCase();
  const transactionId = typeof data?.transactionId === 'string' ? data.transactionId : undefined;
  const notificationId = typeof data?.notificationId === 'string' ? data.notificationId : undefined;
  const type = data?.type;

  if (resolvedAction === 'VIEW_INVOICE') {
    if (transactionId) {
      navigationRef.navigate('TransactionDetails', { transactionId, autoDownloadInvoice: true });
    } else {
      navigationRef.navigate('MainTabs', { screen: 'HistoryTab' });
    }
    return;
  }

  if (resolvedAction === 'VIEW_TRANSACTION' || (resolvedAction === '' && transactionId)) {
    if (transactionId) {
      navigationRef.navigate('TransactionDetails', { transactionId });
    } else {
      navigationRef.navigate('MainTabs', { screen: 'HistoryTab' });
    }
    return;
  }

  if (type === 'TRANSACTION_COMPLETED' && resolvedAction !== 'VIEW_DETAILS') {
    navigationRef.navigate('MainTabs', { screen: 'HistoryTab' });
    return;
  }

  navigationRef.navigate('Notifications', notificationId ? { selectedNotificationId: notificationId } : undefined);
};

export const flushPendingNotificationNavigation = () => {
  if (pendingNav && navigationRef.isReady()) {
    const { data, actionId } = pendingNav;
    pendingNav = null;
    navigateFromNotification(data, actionId);
  }
};

