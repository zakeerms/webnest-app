import React, {type ComponentProps} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {useAppTheme} from '../theme/useAppTheme';
import {haptics} from '../utils/haptics';
import {SiteIcon} from './SiteIcon';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const SPRING = {stiffness: 420, damping: 24, mass: 0.5};
/** Every dock icon, the recent-site image included, uses this size so they look equal. */
const ICON_SIZE = 27;
/** The recent site's icon is a picture, so it needs a little more room to read as the same size. */
const RECENT_SIZE = 34;
type IoniconName = ComponentProps<typeof Ionicons>['name'];

export type DockNavKey = 'dashboard' | 'add' | 'search' | 'settings';

interface DockMenuProps {
  /** Kept for callers; colours now come from the theme. */
  mode?: 'light' | 'dark';
  activeItem: DockNavKey;
  centerActive?: boolean;
  /** Icon of the most recently used site, shown on the "Recent" button. */
  centerImageUri?: string | null;
  centerFallbackLabel?: string;
  unreadCount?: number;
  bottomInset?: number;
  hidden?: boolean;
  /** Slide the dock in. Only on the very first launch. */
  animateIn?: boolean;
  onPressDashboard: () => void;
  onPressAdd: () => void;
  /** Opens the most recently used site. */
  onPressCenter: () => void;
  onPressSearch: () => void;
  onPressSettings: () => void;
}

interface DockButtonProps {
  label: string;
  icon: IoniconName;
  activeIcon: IoniconName;
  active: boolean;
  badgeCount?: number;
  onPress: () => void;
}

const DockButton = ({label, icon, activeIcon, active, badgeCount, onPress}: DockButtonProps) => {
  const {palette} = useAppTheme();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({transform: [{scale: scale.value}]}));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{selected: active}}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      onPressIn={() => {
        scale.value = withSpring(0.86, SPRING);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING);
      }}
      style={[styles.slot, animatedStyle]}>
      <View style={[styles.navButton, active ? {backgroundColor: palette.dockActiveSoft} : null]}>
        <Ionicons
          name={active ? activeIcon : icon}
          size={ICON_SIZE}
          color={active ? palette.dockActiveIcon : palette.dockInk}
        />
      </View>
      {badgeCount && badgeCount > 0 ? (
        <View style={[styles.badge, {backgroundColor: palette.danger}]}>
          <Text style={styles.badgeText}>{badgeCount > 99 ? '99+' : String(badgeCount)}</Text>
        </View>
      ) : null}
    </AnimatedPressable>
  );
};

/** Floating dock: Home · Search · Add · Recent · Settings. */
export const DockMenu = ({
  activeItem,
  centerImageUri,
  centerFallbackLabel,
  unreadCount = 0,
  bottomInset = 0,
  hidden = false,
  animateIn = false,
  onPressDashboard,
  onPressAdd,
  onPressCenter,
  onPressSearch,
  onPressSettings,
}: DockMenuProps) => {
  const {palette, isDark} = useAppTheme();
  const addScale = useSharedValue(1);
  const recentScale = useSharedValue(1);
  const recentLabel = (centerFallbackLabel || 'W').trim();

  const addStyle = useAnimatedStyle(() => ({transform: [{scale: addScale.value}]}));
  const recentStyle = useAnimatedStyle(() => ({transform: [{scale: recentScale.value}]}));

  if (hidden) {
    return null;
  }

  return (
    <Animated.View
      entering={animateIn ? FadeInDown.springify().damping(16) : undefined}
      pointerEvents="box-none"
      style={[styles.wrap, {bottom: Math.max(bottomInset + 8, 18)}]}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: palette.dock,
            borderColor: isDark ? palette.glassBorder : 'rgba(255, 255, 255, 0.1)',
            shadowColor: palette.shadow,
          },
        ]}>
        <DockButton
          label="Home"
          icon="grid-outline"
          activeIcon="grid"
          active={activeItem === 'dashboard'}
          onPress={onPressDashboard}
        />
        <DockButton
          label="Search"
          icon="search-outline"
          activeIcon="search"
          active={activeItem === 'search'}
          badgeCount={unreadCount}
          onPress={onPressSearch}
        />

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel="Add a site"
          onPress={() => {
            haptics.press();
            onPressAdd();
          }}
          onPressIn={() => {
            addScale.value = withSpring(0.9, SPRING);
          }}
          onPressOut={() => {
            addScale.value = withSpring(1, SPRING);
          }}
          style={[styles.slot, addStyle]}>
          <View style={[styles.addButton, {backgroundColor: palette.accent, shadowColor: palette.accent}]}>
            <Ionicons name="add" size={ICON_SIZE + 4} color={palette.accentInk} />
          </View>
        </AnimatedPressable>

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={`Open ${recentLabel}`}
          onPress={() => {
            haptics.tap();
            onPressCenter();
          }}
          onPressIn={() => {
            recentScale.value = withSpring(0.86, SPRING);
          }}
          onPressOut={() => {
            recentScale.value = withSpring(1, SPRING);
          }}
          style={[styles.slot, recentStyle]}>
          <View style={styles.navButton}>
            <SiteIcon uri={centerImageUri} label={recentLabel} size={RECENT_SIZE} radius={10} />
          </View>
        </AnimatedPressable>

        <DockButton
          label="Settings"
          icon="settings-outline"
          activeIcon="settings"
          active={activeItem === 'settings'}
          onPress={onPressSettings}
        />
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 18,
    right: 18,
    alignItems: 'center',
    zIndex: 9999,
    elevation: 20,
  },
  bar: {
    width: '100%',
    maxWidth: 460,
    height: 70,
    borderRadius: 35,
    borderWidth: 1,
    paddingHorizontal: 6,
    flexDirection: 'row',
    alignItems: 'center',
    shadowOpacity: 0.28,
    shadowOffset: {width: 0, height: 16},
    shadowRadius: 26,
    elevation: 18,
  },
  // Five equal-width slots so the gaps between buttons match.
  slot: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.5,
    shadowOffset: {width: 0, height: 8},
    shadowRadius: 14,
    elevation: 10,
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
});
