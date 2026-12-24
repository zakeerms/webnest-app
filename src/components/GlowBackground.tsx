import React, {useEffect} from 'react';
import {StyleSheet, View} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import {darkPalette} from '../theme/palette';
import {useAppTheme} from '../theme/useAppTheme';

// React Native has no CSS blur, so each glow is a stack of concentric circles
// whose opacity builds toward the centre. That reads as a soft radial glow.
const RINGS = 9;

interface GlowBlobProps {
  color: string;
  size: number;
  strength: number;
  style: object;
  driftX: number;
  driftY: number;
  duration: number;
  animated: boolean;
}

const GlowBlob = ({color, size, strength, style, driftX, driftY, duration, animated: drift}: GlowBlobProps) => {
  const t = useSharedValue(0);

  useEffect(() => {
    if (!drift) {
      t.value = 0;
      return;
    }
    t.value = withRepeat(
      withTiming(1, {duration, easing: Easing.inOut(Easing.sin)}),
      -1,
      true,
    );
  }, [drift, duration, t]);

  const animated = useAnimatedStyle(() => ({
    transform: [
      {translateX: t.value * driftX},
      {translateY: t.value * driftY},
      {scale: 1 + t.value * 0.08},
    ],
  }));

  return (
    <Animated.View style={[styles.blob, {width: size, height: size}, style, animated]}>
      {Array.from({length: RINGS}).map((_, index) => {
        const ringSize = size * (1 - index / RINGS);
        return (
          <View
            key={index}
            style={[
              styles.ring,
              {
                width: ringSize,
                height: ringSize,
                borderRadius: ringSize / 2,
                backgroundColor: color,
                opacity: strength / RINGS,
              },
            ]}
          />
        );
      })}
    </Animated.View>
  );
};

interface GlowBackgroundProps {
  /** Brighter glows, used on the first-launch screen. */
  intense?: boolean;
  /** Always use the dark look, whatever the theme (first-launch screen). */
  forceDark?: boolean;
  /** Let the glows drift. Off by default so everyday screens stay calm; the first-launch
   * screen turns it on. */
  animated?: boolean;
}

/** Soft violet / coral / teal glows behind a screen. Purely decorative. */
export const GlowBackground = ({
  intense = false,
  forceDark = false,
  animated = intense,
}: GlowBackgroundProps) => {
  const theme = useAppTheme();
  const palette = forceDark ? darkPalette : theme.palette;
  const isDark = forceDark || theme.isDark;
  const boost = intense ? 1.5 : 1;
  const base = isDark ? 0.62 : 0.4;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.clip, {backgroundColor: palette.background}]}>
      <GlowBlob
        color={palette.glowA}
        size={420}
        strength={base * boost}
        style={styles.blobA}
        driftX={-40}
        driftY={30}
        duration={22000}
        animated={animated}
      />
      <GlowBlob
        color={palette.glowB}
        size={360}
        strength={base * 0.8 * boost}
        style={styles.blobB}
        driftX={50}
        driftY={-36}
        duration={27000}
        animated={animated}
      />
      <GlowBlob
        color={palette.glowC}
        size={340}
        strength={base * 0.7 * boost}
        style={styles.blobC}
        driftX={-30}
        driftY={-44}
        duration={31000}
        animated={animated}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  blob: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
  },
  blobA: {
    right: -170,
    top: -150,
  },
  blobB: {
    left: -190,
    top: '38%',
  },
  blobC: {
    right: -150,
    bottom: -60,
  },
});
