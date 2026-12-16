/**
 * @format
 */

globalThis.RNFB_SILENCE_MODULAR_DEPRECATION_WARNINGS = true;

import { AppRegistry } from 'react-native';
import messaging from '@react-native-firebase/messaging';
import notifee, { EventType } from '@notifee/react-native';
import App from './App';
import { name as appName } from './app.json';
import {
  displayForegroundNotification,
  handleCustomerNotificationInteraction,
} from './src/services/notificationService';

messaging().setBackgroundMessageHandler(async (remoteMessage) => {
  if (!remoteMessage.notification && remoteMessage.data) {
    await displayForegroundNotification(remoteMessage);
  }
});

notifee.onBackgroundEvent(async ({ type, detail }) => {
  if (type === EventType.PRESS || type === EventType.ACTION_PRESS) {
    handleCustomerNotificationInteraction(detail.notification?.data, detail.pressAction?.id);
    if (detail.notification?.id) {
      await notifee.cancelNotification(detail.notification.id);
    }
  }
});

AppRegistry.registerComponent(appName, () => App);
