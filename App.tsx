import React from 'react';
import { LogBox } from 'react-native';
import RootNavigator from './src/navigation/RootNavigator';

// Ignore specific dev-only warnings
LogBox.ignoreLogs([
  'Warning: SafeAreaProvider: `ref` is not a prop.',
  'Warning: Function components cannot be given refs.',
  'This method is deprecated (as well as all React Native Firebase namespaced API)',
]);

import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppToast } from './src/components/AppToast';

function App(): React.JSX.Element {
  return (
    <SafeAreaProvider>
      <RootNavigator />
      <AppToast />
    </SafeAreaProvider>
  );
}

export default App;

