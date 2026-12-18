import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import AuthNavigator from './AuthNavigator';
import CustomerNavigator from './CustomerNavigator';
import { useAuthStore } from '../store/authStore';
import { useNotificationStore } from '../store/notificationStore';
import LoadingScreen from '../components/LoadingScreen';
import {
  navigationRef,
  flushPendingNotificationNavigation,
} from './navigationRef';
import {
  registerCustomerDeviceToken,
  startCustomerPushListeners,
} from '../services/notificationService';

const RootNavigator = () => {
  const { isAuthenticated, checkSession, user } = useAuthStore();
  const [loading, setLoading] = React.useState(true);

  useEffect(() => {
    const init = async () => {
      try {
        // Add a 10 second timeout so the app never hangs forever
        await Promise.race([
          checkSession(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Session check timed out')), 10000)
          )
        ]);
      } catch {
        // Continue silently as logged out when session check fails or times out
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [checkSession]);

  useEffect(() => {
    if (!isAuthenticated) return;
    flushPendingNotificationNavigation();
    void registerCustomerDeviceToken();
    void useNotificationStore.getState().loadNotifications();
    const cleanup = startCustomerPushListeners(() => {
      void useNotificationStore.getState().loadNotifications();
    });
    return cleanup;
  }, [isAuthenticated]);

  if (loading) {
    return <LoadingScreen message="Starting Vardan FuelPerks..." />;
  }

  return (
    <NavigationContainer ref={navigationRef} onReady={flushPendingNotificationNavigation}>
      {isAuthenticated ? <CustomerNavigator /> : <AuthNavigator />}
    </NavigationContainer>
  );
};

export default RootNavigator;
