import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import Animated, {ZoomIn} from 'react-native-reanimated';
import {useAppTheme} from '../theme/useAppTheme';
import {haptics} from '../utils/haptics';

interface EmptyStateProps {
  onPressAdd: () => void;
}

export const EmptyState = ({onPressAdd}: EmptyStateProps) => {
  const {palette} = useAppTheme();

  return (
    <Animated.View
      entering={ZoomIn.springify().damping(15)}
      style={[styles.container, {borderColor: palette.glassBorder, backgroundColor: palette.glass}]}>
      <View style={[styles.iconBubble, {backgroundColor: palette.accentSoft}]}>
        <Ionicons name="sparkles" size={28} color={palette.accent} />
      </View>
      <Text style={[styles.title, {color: palette.textPrimary}]}>Your Nest is empty</Text>
      <Text style={[styles.description, {color: palette.textSecondary}]}>
        Add a website and it opens full screen, like a real app, with one tap.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          haptics.press();
          onPressAdd();
        }}
        style={({pressed}) => [
          styles.button,
          {backgroundColor: palette.accent, shadowColor: palette.accent},
          pressed ? styles.pressed : null,
        ]}>
        <Ionicons name="add" size={20} color={palette.accentInk} />
        <Text style={[styles.buttonText, {color: palette.accentInk}]}>Add your first site</Text>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 28,
    borderWidth: 1,
    marginTop: 40,
    marginHorizontal: 6,
    paddingHorizontal: 24,
    paddingVertical: 32,
    alignItems: 'center',
  },
  iconBubble: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  description: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 22,
  },
  button: {
    height: 52,
    paddingHorizontal: 22,
    borderRadius: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: {width: 0, height: 8},
    elevation: 8,
  },
  pressed: {
    opacity: 0.85,
    transform: [{scale: 0.97}],
  },
  buttonText: {
    fontWeight: '700',
    fontSize: 16,
  },
});
