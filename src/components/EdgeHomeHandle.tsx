import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  GestureResponderEvent,
  PanResponder,
  PanResponderGestureState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import {haptics} from '../utils/haptics';

interface EdgeHomeHandleProps {
  /** Highest allowed top offset of the handle's touch zone. */
  minTop: number;
  /** Lowest allowed top offset of the handle's touch zone. */
  maxTop: number;
  /** Where the handle sits when the user has never moved it. */
  defaultTop: number;
  /** Remembered position as 0 (minTop) – 1 (maxTop); null = use defaultTop. */
  savedRatio: number | null;
  onPositionChange: (ratio: number) => void;
  onGoHome: () => void;
  /** Shows a reload button next to "My apps" when given. */
  onReload?: () => void;
  /** True when the website behind is dark, so the handle should be light. */
  websiteDarkMode?: boolean;
  /** Fade the handle a little while the page is scrolling. */
  dimmed?: boolean;
}

// The touch zone is wider than the visible line so it's easy to hit, but kept
// narrow so it doesn't swallow taps meant for the website.
const ZONE_WIDTH = 22;
const ZONE_HEIGHT = 72;
const LINE_WIDTH = 5;
const LINE_HEIGHT = 52;
const PILL_HEIGHT = 46;
const TAP_SLOP = 6;
const AUTO_CLOSE_MS = 3000;
const PILL_HIDDEN_X = -240;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

export const EdgeHomeHandle = ({
  minTop,
  maxTop,
  defaultTop,
  savedRatio,
  onPositionChange,
  onGoHome,
  onReload,
  websiteDarkMode = false,
  dimmed = false,
}: EdgeHomeHandleProps) => {
  const range = Math.max(0, maxTop - minTop);
  const resolveTop = useCallback(
    () =>
      savedRatio === null
        ? clamp(defaultTop, minTop, maxTop)
        : clamp(minTop + savedRatio * range, minTop, maxTop),
    [defaultTop, maxTop, minTop, range, savedRatio],
  );

  const [expanded, setExpanded] = useState(false);
  const [pillTop, setPillTop] = useState(resolveTop());
  const position = useRef(new Animated.Value(resolveTop())).current;
  const currentTopRef = useRef(resolveTop());
  const startTopRef = useRef(currentTopRef.current);
  const draggingRef = useRef(false);
  const lineOpacity = useRef(new Animated.Value(1)).current;
  const pillX = useRef(new Animated.Value(PILL_HIDDEN_X)).current;
  const backdrop = useRef(new Animated.Value(0)).current;
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lineColor = websiteDarkMode ? 'rgba(255, 255, 255, 0.5)' : 'rgba(20, 24, 32, 0.38)';
  const pillColor = websiteDarkMode ? 'rgba(244, 247, 255, 0.96)' : 'rgba(18, 21, 30, 0.92)';
  const pillTextColor = websiteDarkMode ? '#121826' : '#FFFFFF';

  // Re-place the handle when the screen bounds or the remembered spot change,
  // but never while the user is dragging it.
  useEffect(() => {
    if (draggingRef.current) {
      return;
    }
    const next = resolveTop();
    currentTopRef.current = next;
    position.setValue(next);
  }, [position, resolveTop]);

  useEffect(() => {
    Animated.timing(lineOpacity, {
      toValue: dimmed ? 0.45 : 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [dimmed, lineOpacity]);

  const clearCloseTimer = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => clearCloseTimer, []);

  const collapse = useCallback(() => {
    clearCloseTimer();
    Animated.parallel([
      Animated.timing(pillX, {toValue: PILL_HIDDEN_X, duration: 180, useNativeDriver: true}),
      Animated.timing(backdrop, {toValue: 0, duration: 180, useNativeDriver: true}),
    ]).start(() => setExpanded(false));
  }, [backdrop, pillX]);

  const expand = useCallback(() => {
    haptics.tap();
    setPillTop(currentTopRef.current + (ZONE_HEIGHT - PILL_HEIGHT) / 2);
    setExpanded(true);
    Animated.parallel([
      Animated.spring(pillX, {toValue: 0, useNativeDriver: true, bounciness: 4, speed: 18}),
      Animated.timing(backdrop, {toValue: 1, duration: 160, useNativeDriver: true}),
    ]).start();
    clearCloseTimer();
    closeTimerRef.current = setTimeout(collapse, AUTO_CLOSE_MS);
  }, [backdrop, collapse, pillX]);

  const handleRelease = useCallback(
    (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
      const wasDrag = draggingRef.current;
      draggingRef.current = false;

      if (!wasDrag && Math.abs(gesture.dx) < TAP_SLOP && Math.abs(gesture.dy) < TAP_SLOP) {
        expand();
        return;
      }

      if (range > 0) {
        onPositionChange((currentTopRef.current - minTop) / range);
      }
    },
    [expand, minTop, onPositionChange, range],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startTopRef.current = currentTopRef.current;
        },
        onPanResponderMove: (_, gesture) => {
          if (!draggingRef.current && Math.abs(gesture.dy) < TAP_SLOP) {
            return;
          }
          draggingRef.current = true;
          const next = clamp(startTopRef.current + gesture.dy, minTop, maxTop);
          currentTopRef.current = next;
          position.setValue(next);
        },
        onPanResponderRelease: handleRelease,
        onPanResponderTerminate: handleRelease,
      }),
    [handleRelease, maxTop, minTop, position],
  );

  const goHome = () => {
    haptics.tap();
    clearCloseTimer();
    pillX.setValue(PILL_HIDDEN_X);
    backdrop.setValue(0);
    setExpanded(false);
    onGoHome();
  };

  const reload = () => {
    haptics.tap();
    collapse();
    onReload?.();
  };

  return (
    <>
      {expanded ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, {opacity: backdrop}]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={collapse}
            accessibilityLabel="Hide home button"
          />
        </Animated.View>
      ) : null}

      <Animated.View
        {...panResponder.panHandlers}
        accessible
        accessibilityRole="button"
        accessibilityLabel="Show home button"
        accessibilityHint="Drag up or down to move it"
        onAccessibilityTap={expand}
        style={[styles.zone, {transform: [{translateY: position}]}]}>
        <Animated.View
          style={[styles.line, {backgroundColor: lineColor, opacity: expanded ? 0 : lineOpacity}]}
        />
      </Animated.View>

      {expanded ? (
        <Animated.View
          style={[styles.pillWrap, {top: pillTop, transform: [{translateX: pillX}]}]}>
          <Pressable
            onPress={goHome}
            accessibilityRole="button"
            accessibilityLabel="My apps"
            style={[styles.pill, {backgroundColor: pillColor}]}>
            <View style={styles.iconGrid}>
              {[0, 1, 2, 3].map(key => (
                <View key={key} style={[styles.iconSquare, {borderColor: pillTextColor}]} />
              ))}
            </View>
            <Text style={[styles.pillText, {color: pillTextColor}]}>My apps</Text>
          </Pressable>
          {onReload ? (
            <Pressable
              onPress={reload}
              accessibilityRole="button"
              accessibilityLabel="Reload page"
              style={[styles.pill, styles.roundPill, {backgroundColor: pillColor}]}>
              <Ionicons name="refresh" size={20} color={pillTextColor} />
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.08)',
  },
  zone: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: ZONE_WIDTH,
    height: ZONE_HEIGHT,
    justifyContent: 'center',
  },
  line: {
    marginLeft: 3,
    width: LINE_WIDTH,
    height: LINE_HEIGHT,
    borderRadius: LINE_WIDTH / 2,
  },
  pillWrap: {
    position: 'absolute',
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  roundPill: {
    width: PILL_HEIGHT,
    paddingLeft: 0,
    paddingRight: 0,
    justifyContent: 'center',
  },
  pill: {
    height: PILL_HEIGHT,
    borderRadius: PILL_HEIGHT / 2,
    paddingLeft: 14,
    paddingRight: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: {width: 0, height: 6},
    elevation: 10,
  },
  iconGrid: {
    width: 18,
    height: 18,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignContent: 'space-between',
  },
  iconSquare: {
    width: 7,
    height: 7,
    borderRadius: 2,
    borderWidth: 1.5,
  },
  pillText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
