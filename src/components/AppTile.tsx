import React, {useEffect, useMemo} from 'react';
import {Pressable, StyleSheet, Text} from 'react-native';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import Animated, {
  Easing,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {WebAppItem} from '../types/models';
import {useAppTheme} from '../theme/useAppTheme';
import {haptics} from '../utils/haptics';
import {SiteIcon} from './SiteIcon';

const PRESS_SPRING = {stiffness: 420, damping: 22, mass: 0.6};

interface AppTileProps {
  item: WebAppItem;
  /** Icon size. */
  size: number;
  /** Width of the grid cell the tile sits in (defaults to the icon size). */
  cellWidth?: number;
  editMode: boolean;
  isActive?: boolean;
  /** Position in the grid for the pop-in on first open; null = no intro animation. */
  introIndex?: number | null;
  onPress: () => void;
  onLongPress: () => void;
  onDelete: () => void;
  onEdit: () => void;
}

export const AppTile = ({
  item,
  size,
  cellWidth,
  editMode,
  isActive,
  introIndex = null,
  onPress,
  onLongPress,
  onDelete,
  onEdit,
}: AppTileProps) => {
  const {palette, isDark} = useAppTheme();
  const rotation = useSharedValue(0);
  const pressScale = useSharedValue(1);
  const radius = Math.round(size * 0.3);

  const staggerDelay = useMemo(() => {
    return item.id
      .split('')
      .reduce((total, char) => total + char.charCodeAt(0), 0) % 130;
  }, [item.id]);

  useEffect(() => {
    if (editMode && !isActive) {
      rotation.value = withRepeat(
        withSequence(
          withTiming(-1.6, {duration: 95 + staggerDelay, easing: Easing.inOut(Easing.quad)}),
          withTiming(1.6, {duration: 115 + staggerDelay, easing: Easing.inOut(Easing.quad)}),
        ),
        -1,
        true,
      );
      return;
    }

    rotation.value = withTiming(0, {duration: 160, easing: Easing.out(Easing.quad)});
  }, [editMode, isActive, rotation, staggerDelay]);

  useEffect(() => {
    pressScale.value = withSpring(isActive ? 1.08 : 1, PRESS_SPRING);
  }, [isActive, pressScale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{rotate: `${rotation.value}deg`}, {scale: pressScale.value}],
  }));

  const entering =
    introIndex === null
      ? undefined
      : ZoomIn.delay(Math.min(introIndex, 16) * 35).springify().damping(14).stiffness(180);

  const badgeInset = Math.max(0, ((cellWidth ?? size + 2) - size) / 2 - 8);
  const glow = isDark ? 'rgba(0, 0, 0, 0.5)' : 'rgba(20, 19, 32, 0.16)';

  return (
    <Animated.View entering={entering} style={[styles.wrapper, {width: cellWidth ?? size + 2}]}>
      <Animated.View style={animatedStyle}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${item.name}`}
          onPress={() => {
            haptics.tap();
            onPress();
          }}
          onLongPress={onLongPress}
          onPressIn={() => {
            pressScale.value = withSpring(0.92, PRESS_SPRING);
          }}
          onPressOut={() => {
            pressScale.value = withSpring(isActive ? 1.08 : 1, PRESS_SPRING);
          }}
          delayLongPress={250}
          style={[
            styles.card,
            {
              width: size,
              height: size,
              borderRadius: radius,
              backgroundColor: palette.card,
              shadowColor: glow,
            },
          ]}>
          <SiteIcon uri={item.faviconUrl} label={item.name} size={size} radius={radius} />
        </Pressable>
      </Animated.View>

      <Text
        style={[styles.label, {color: palette.textPrimary}]}
        numberOfLines={1}
        ellipsizeMode="tail">
        {item.name}
      </Text>

      {editMode ? (
        <>
          <Pressable
            onPress={() => {
              haptics.warning();
              onDelete();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Move ${item.name} to Trash`}
            hitSlop={10}
            style={[styles.badge, {left: badgeInset, backgroundColor: palette.danger, borderColor: palette.background}]}>
            <Ionicons name="remove" size={15} color="#FFFFFF" />
          </Pressable>

          <Pressable
            onPress={() => {
              haptics.tap();
              onEdit();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${item.name}`}
            hitSlop={10}
            style={[styles.badge, {right: badgeInset, backgroundColor: palette.accent, borderColor: palette.background}]}>
            <Ionicons name="pencil" size={11} color={palette.accentInk} />
          </Pressable>
        </>
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    marginBottom: 18,
  },
  card: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 1,
    shadowRadius: 12,
    shadowOffset: {width: 0, height: 8},
    elevation: 5,
  },
  label: {
    marginTop: 8,
    width: '100%',
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
  },
  badge: {
    position: 'absolute',
    top: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
