import React from 'react';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import {AddEditScreen} from '../screens/AddEditScreen';
import {BrowserScreen} from '../screens/BrowserScreen';
import {HomeScreen} from '../screens/HomeScreen';
import {OnboardingScreen} from '../screens/OnboardingScreen';
import {SettingsScreen} from '../screens/SettingsScreen';
import {useWebNestStore} from '../store/useWebNestStore';
import {RootStackParamList} from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator = () => {
  const onboardingCompleted = useWebNestStore(
    state => state.settings.onboardingCompleted,
  );
  const appCount = useWebNestStore(state => state.apps.length);
  const showOnboarding = !onboardingCompleted && appCount === 0;

  return (
    <Stack.Navigator
      key={showOnboarding ? 'onboarding' : 'main'}
      screenOptions={{headerShown: false}}
      initialRouteName={showOnboarding ? 'Onboarding' : 'Home'}>
      <Stack.Screen name="Onboarding" component={OnboardingScreen} />
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen
        name="Browser"
        component={BrowserScreen}
        options={{animation: 'fade'}}
      />
      <Stack.Screen
        name="AddEdit"
        component={AddEditScreen}
        // A sheet that slides up over the home screen (native page sheet on iOS).
        options={{presentation: 'modal', animation: 'slide_from_bottom'}}
      />
      <Stack.Screen
        name="Settings"
        component={SettingsScreen}
        options={{animation: 'slide_from_right'}}
      />
    </Stack.Navigator>
  );
};
