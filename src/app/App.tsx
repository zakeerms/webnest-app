import React from 'react';
import {StatusBar, StyleSheet, View} from 'react-native';
import {NavigationContainer} from '@react-navigation/native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {DockVisibilityProvider} from '../components/DockVisibilityContext';
import {UpdatePromptSheet} from '../components/UpdatePromptSheet';
import {RootNavigator} from '../navigation/RootNavigator';
import {useHomeShortcuts} from '../services/homeShortcuts';
import {navigationRef, useShareIntake} from '../services/shareIntake';
import {useUpdatePrompt} from '../services/updateCheck';
import {useWebNestStore} from '../store/useWebNestStore';
import {buildNavigationTheme, useAppTheme} from '../theme/useAppTheme';

const AppBody = () => {
  const {isDark, resolvedMode, palette} = useAppTheme();
  // Links shared to WebNest from a browser's share sheet are added automatically.
  useShareIntake();
  // Home screen shortcuts, the widget, Shortcuts and quick actions open apps directly.
  useHomeShortcuts();
  // Tells people when the store has a newer WebNest (not during first-launch onboarding).
  const {release, dismiss} = useUpdatePrompt();
  const pastOnboarding = useWebNestStore(
    state => state.settings.onboardingCompleted || state.apps.length > 0,
  );

  return (
    <View style={[styles.container, {backgroundColor: palette.background}]}>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={palette.background}
      />
      <DockVisibilityProvider>
        <NavigationContainer ref={navigationRef} theme={buildNavigationTheme(resolvedMode)}>
          <RootNavigator />
        </NavigationContainer>
      </DockVisibilityProvider>
      <UpdatePromptSheet release={pastOnboarding ? release : null} onDismiss={dismiss} />
    </View>
  );
};

export const App = () => (
  <GestureHandlerRootView style={styles.gestureRoot}>
    <SafeAreaProvider>
      <AppBody />
    </SafeAreaProvider>
  </GestureHandlerRootView>
);

const styles = StyleSheet.create({
  gestureRoot: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
});
