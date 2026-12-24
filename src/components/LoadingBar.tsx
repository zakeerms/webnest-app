import React, {useEffect} from 'react';
import {StyleSheet} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import {useAppTheme} from '../theme/useAppTheme';

interface LoadingBarProps {
  /** Distance from the top of the screen. */
  top: number;
  visible: boolean;
  /** 0–1 page load progress. */
  progress: number;
}

/** Thin glowing progress line across the top, so the page stays visible and usable while loading. */
export const LoadingBar = ({top, visible, progress}: LoadingBarProps) => {
  const {palette} = useAppTheme();
  const width = useSharedValue(0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      opacity.value = withTiming(1, {duration: 120});
      // Never sit at 0 — show a little movement right away.
      const target = Math.max(0.12, Math.min(progress, 0.96));
      width.value = withTiming(target, {duration: 260, easing: Easing.out(Easing.cubic)});
      return;
    }

    width.value = withTiming(1, {duration: 180, easing: Easing.out(Easing.cubic)});
    opacity.value = withDelay(160, withTiming(0, {duration: 220}));
  }, [opacity, progress, visible, width]);

  const animated = useAnimatedStyle(() => ({
    width: `${width.value * 100}%`,
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.bar,
        {top, backgroundColor: palette.accent, shadowColor: palette.accent},
        animated,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    height: 3,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
    shadowOpacity: 0.8,
    shadowRadius: 6,
    shadowOffset: {width: 0, height: 0},
    elevation: 3,
    zIndex: 50,
  },
});
