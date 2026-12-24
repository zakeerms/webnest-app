import React, {useEffect, useMemo, useState} from 'react';
import {LayoutChangeEvent, Pressable, StyleSheet, Text, View} from 'react-native';
import {Gesture, GestureDetector, ScrollView} from 'react-native-gesture-handler';
import {Ionicons} from '@react-native-vector-icons/ionicons';
import Animated, {
  SharedValue,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {useAppTheme} from '../theme/useAppTheme';
import {HomePill} from '../utils/homeFilters';

const GAP = 8;
const PILL_HEIGHT = 38;
const LONG_PRESS_MS = 280;
const SETTLE = {damping: 20, stiffness: 260, mass: 0.7};

/** Left edge of each pill for this order and these widths. */
const layoutFor = (order: string[], widths: Record<string, number>): Record<string, number> => {
  'worklet';
  const lefts: Record<string, number> = {};
  let x = 0;
  for (let i = 0; i < order.length; i += 1) {
    lefts[order[i]] = x;
    x += (widths[order[i]] ?? 0) + GAP;
  }
  return lefts;
};

interface PillProps {
  pill: HomePill;
  selected: boolean;
  starred: boolean;
  order: SharedValue<string[]>;
  widths: SharedValue<Record<string, number>>;
  activeId: SharedValue<string | null>;
  dragLeft: SharedValue<number>;
  onMeasure: (id: string, width: number) => void;
  onPress: (id: string) => void;
  onHold: (id: string) => void;
  onDragStart: () => void;
  onSlotChange: () => void;
  onDrop: (order: string[], moved: boolean, id: string) => void;
}

const Pill = ({
  pill,
  selected,
  starred,
  order,
  widths,
  activeId,
  dragLeft,
  onMeasure,
  onPress,
  onHold,
  onDragStart,
  onSlotChange,
  onDrop,
}: PillProps) => {
  const {palette} = useAppTheme();
  const id = pill.id;
  const startLeft = useSharedValue(0);
  const lifted = useSharedValue(0);
  const pressed = useSharedValue(0);

  const lefts = useDerivedValue(() => layoutFor(order.value, widths.value));

  const pan = Gesture.Pan()
    .activateAfterLongPress(LONG_PRESS_MS)
    .onStart(() => {
      startLeft.value = lefts.value[id] ?? 0;
      dragLeft.value = startLeft.value;
      activeId.value = id;
      lifted.value = withTiming(1, {duration: 140});
      runOnJS(onDragStart)();
    })
    .onUpdate(event => {
      dragLeft.value = startLeft.value + event.translationX;
      const width = widths.value[id] ?? 0;
      const center = dragLeft.value + width / 2;
      // Where would the held pill land? Walk the other pills and slot it in by its centre.
      const others = order.value.filter(other => other !== id);
      let x = 0;
      let target = others.length;
      for (let i = 0; i < others.length; i += 1) {
        const w = widths.value[others[i]] ?? 0;
        if (center < x + w / 2) {
          target = i;
          break;
        }
        x += w + GAP;
      }
      const next = [...others.slice(0, target), id, ...others.slice(target)];
      if (next.join('|') !== order.value.join('|')) {
        order.value = next;
        runOnJS(onSlotChange)();
      }
    })
    .onFinalize((event, success) => {
      if (activeId.value !== id) {
        return;
      }
      activeId.value = null;
      lifted.value = withTiming(0, {duration: 180});
      const moved = Math.abs(event.translationX) > 8;
      runOnJS(onDrop)(order.value, moved || !success, id);
    });

  const tap = Gesture.Tap()
    .maxDuration(LONG_PRESS_MS)
    .onBegin(() => {
      pressed.value = withTiming(1, {duration: 80});
    })
    .onFinalize(() => {
      pressed.value = withTiming(0, {duration: 120});
    })
    .onEnd(() => {
      runOnJS(onPress)(id);
    });

  // Holding without moving also activates the pan; releasing then opens the pill's options.
  const gesture = Gesture.Exclusive(pan, tap);

  const style = useAnimatedStyle(() => {
    const isActive = activeId.value === id;
    const slot = lefts.value[id] ?? 0;
    // Until every pill is measured, sit still (no springing in from the left on launch).
    const ready = order.value.every(other => widths.value[other] !== undefined);
    return {
      zIndex: isActive ? 10 : 0,
      opacity: ready ? 1 : 0,
      transform: [
        {translateX: isActive ? dragLeft.value : ready ? withSpring(slot, SETTLE) : slot},
        {scale: 1 + lifted.value * 0.08 - pressed.value * 0.04},
      ],
    };
  });

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessible
        accessibilityRole="tab"
        accessibilityState={{selected}}
        accessibilityLabel={pill.label}
        accessibilityHint="Hold and drag to move"
        accessibilityActions={[{name: 'activate'}, {name: 'longpress'}]}
        onAccessibilityAction={e =>
          e.nativeEvent.actionName === 'longpress' ? onHold(id) : onPress(id)
        }
        onLayout={(event: LayoutChangeEvent) => onMeasure(id, event.nativeEvent.layout.width)}
        style={[
          styles.pill,
          selected
            ? {backgroundColor: palette.textPrimary, borderColor: palette.textPrimary}
            : {backgroundColor: palette.glass, borderColor: palette.glassBorder},
          style,
        ]}>
        {starred ? (
          <Ionicons
            name={selected ? 'star' : 'star-outline'}
            size={13}
            color={selected ? palette.background : palette.textSecondary}
          />
        ) : null}
        <Text
          numberOfLines={1}
          style={[styles.pillText, {color: selected ? palette.background : palette.textPrimary}]}>
          {pill.label}
        </Text>
      </Animated.View>
    </GestureDetector>
  );
};

interface SortablePillRowProps {
  pills: HomePill[];
  selectedId: string;
  starredId?: string;
  onSelect: (id: string) => void;
  /** Hold on a pill without dragging it. */
  onHold: (id: string) => void;
  onReorder: (ids: string[]) => void;
  onAdd: () => void;
  onDragStart?: () => void;
  onSlotChange?: () => void;
}

/**
 * The home screen's category pills. Tap to filter; hold and drag a pill left or right to
 * move it; hold without moving to rename it.
 */
export const SortablePillRow = ({
  pills,
  selectedId,
  starredId,
  onSelect,
  onHold,
  onReorder,
  onAdd,
  onDragStart,
  onSlotChange,
}: SortablePillRowProps) => {
  const {palette} = useAppTheme();
  const ids = useMemo(() => pills.map(pill => pill.id), [pills]);
  const order = useSharedValue(ids);
  const widths = useSharedValue<Record<string, number>>({});
  const activeId = useSharedValue<string | null>(null);
  const dragLeft = useSharedValue(0);
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    order.value = ids;
  }, [ids, order]);

  const onMeasure = (id: string, width: number) => {
    if (measured[id] === width) {
      return;
    }
    setMeasured(current => {
      const next = {...current, [id]: width};
      widths.value = next;
      return next;
    });
  };

  const rowWidth =
    ids.reduce((total, id) => total + (measured[id] ?? 0), 0) + GAP * Math.max(ids.length - 1, 0);

  return (
    <ScrollView
      horizontal
      scrollEnabled={!dragging}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
      accessibilityRole="tablist">
      <View style={[styles.track, {width: rowWidth}]}>
        {pills.map(pill => (
          <Pill
            key={pill.id}
            pill={pill}
            selected={pill.id === selectedId}
            starred={pill.id === starredId}
            order={order}
            widths={widths}
            activeId={activeId}
            dragLeft={dragLeft}
            onMeasure={onMeasure}
            onPress={onSelect}
            onHold={onHold}
            onDragStart={() => {
              setDragging(true);
              onDragStart?.();
            }}
            onSlotChange={() => onSlotChange?.()}
            onDrop={(nextOrder, moved, id) => {
              setDragging(false);
              if (moved) {
                onReorder(nextOrder);
              } else {
                onHold(id);
              }
            }}
          />
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New category"
        onPress={onAdd}
        style={({pressed}) => [
          styles.pill,
          styles.pillAdd,
          {borderColor: palette.glassBorder, backgroundColor: palette.glass},
          pressed ? styles.pressed : null,
        ]}>
        <Ionicons name="add" size={18} color={palette.textSecondary} />
      </Pressable>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: {
    gap: GAP,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  track: {
    height: PILL_HEIGHT,
  },
  pill: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: PILL_HEIGHT,
    borderRadius: PILL_HEIGHT / 2,
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillText: {
    fontSize: 14,
    fontWeight: '700',
    maxWidth: 160,
  },
  pressed: {
    opacity: 0.8,
  },
  pillAdd: {
    position: 'relative',
    width: PILL_HEIGHT,
    paddingHorizontal: 0,
    justifyContent: 'center',
  },
});
