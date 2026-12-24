import React, {useCallback, useEffect, useState} from 'react';
import {LayoutChangeEvent, StyleProp, StyleSheet, useWindowDimensions, View, ViewStyle} from 'react-native';
import {Gesture, GestureDetector} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  scrollTo,
  SharedValue,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

type Positions = Record<string, number>;

const SETTLE_SPRING = {damping: 20, stiffness: 260, mass: 0.7};
const LONG_PRESS_MS = 160;
/** Distance from the top/bottom of the screen where dragging a tile scrolls the grid. */
const EDGE_ZONE = 110;
const MAX_SCROLL_STEP = 9;

const buildPositions = (ids: string[]): Positions => {
  const positions: Positions = {};
  ids.forEach((id, index) => {
    positions[id] = index;
  });
  return positions;
};

interface SortableGridProps<T> {
  data: T[];
  keyExtractor: (item: T) => string;
  columns: number;
  cellWidth: number;
  rowHeight: number;
  renderItem: (item: T, state: {isActive: boolean}) => React.ReactNode;
  onDragStart?: () => void;
  onSlotChange?: () => void;
  onDragEnd: (orderedIds: string[]) => void;
  header?: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Space covered by overlays at the bottom (e.g. the dock) where auto-scroll should kick in. */
  bottomInset?: number;
}

interface ItemProps {
  id: string;
  index: number;
  columns: number;
  cellWidth: number;
  rowHeight: number;
  count: number;
  positions: SharedValue<Positions>;
  activeId: SharedValue<string | null>;
  dragX: SharedValue<number>;
  dragY: SharedValue<number>;
  fingerY: SharedValue<number>;
  scrollY: SharedValue<number>;
  scrollAtStart: SharedValue<number>;
  onStart: (id: string) => void;
  onSlotChange: () => void;
  onEnd: () => void;
  children: React.ReactNode;
}

const SortableItem = ({
  id,
  index,
  columns,
  cellWidth,
  rowHeight,
  count,
  positions,
  activeId,
  dragX,
  dragY,
  fingerY,
  scrollY,
  scrollAtStart,
  onStart,
  onSlotChange,
  onEnd,
  children,
}: ItemProps) => {
  const x = useSharedValue((index % columns) * cellWidth);
  const y = useSharedValue(Math.floor(index / columns) * rowHeight);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const lifted = useSharedValue(0);

  // Slide into the new slot whenever the order changes (except while this tile is held).
  useAnimatedReaction(
    () => positions.value[id],
    (slot, previous) => {
      if (slot === undefined || slot === previous || activeId.value === id) {
        return;
      }
      x.value = withSpring((slot % columns) * cellWidth, SETTLE_SPRING);
      y.value = withSpring(Math.floor(slot / columns) * rowHeight, SETTLE_SPRING);
    },
    [columns, cellWidth, rowHeight],
  );

  const gesture = Gesture.Pan()
    .activateAfterLongPress(LONG_PRESS_MS)
    .onStart(event => {
      startX.value = x.value;
      startY.value = y.value;
      dragX.value = x.value;
      dragY.value = y.value;
      fingerY.value = event.absoluteY;
      scrollAtStart.value = scrollY.value;
      activeId.value = id;
      lifted.value = withTiming(1, {duration: 140});
      runOnJS(onStart)(id);
    })
    .onUpdate(event => {
      fingerY.value = event.absoluteY;
      dragX.value = startX.value + event.translationX;
      dragY.value = startY.value + event.translationY + (scrollY.value - scrollAtStart.value);

      const col = Math.min(Math.max(Math.round(dragX.value / cellWidth), 0), columns - 1);
      const row = Math.max(Math.round(dragY.value / rowHeight), 0);
      const target = Math.min(row * columns + col, count - 1);
      const from = positions.value[id];

      if (target !== from) {
        const next: Positions = {};
        const current = positions.value;
        for (const key in current) {
          const slot = current[key];
          if (key === id) {
            next[key] = target;
          } else if (from < target && slot > from && slot <= target) {
            next[key] = slot - 1;
          } else if (from > target && slot >= target && slot < from) {
            next[key] = slot + 1;
          } else {
            next[key] = slot;
          }
        }
        positions.value = next;
        runOnJS(onSlotChange)();
      }
    })
    .onFinalize(() => {
      if (activeId.value !== id) {
        return;
      }
      const slot = positions.value[id];
      x.value = dragX.value;
      y.value = dragY.value;
      x.value = withSpring((slot % columns) * cellWidth, SETTLE_SPRING);
      y.value = withSpring(Math.floor(slot / columns) * rowHeight, SETTLE_SPRING);
      lifted.value = withTiming(0, {duration: 180});
      activeId.value = null;
      runOnJS(onEnd)();
    });

  const animatedStyle = useAnimatedStyle(() => {
    const isActive = activeId.value === id;
    return {
      zIndex: isActive ? 100 : 0,
      transform: [
        {translateX: isActive ? dragX.value : x.value},
        {translateY: isActive ? dragY.value : y.value},
        {scale: 1 + lifted.value * 0.04},
      ],
      opacity: 1 - lifted.value * 0.08,
    };
  });

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.cell, {width: cellWidth, height: rowHeight}, animatedStyle]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
};

/**
 * A grid you can reorder by long-pressing and dragging a tile. Other tiles spring out of
 * the way as you move, and the grid scrolls when you drag near the top or bottom edge.
 */
export function SortableGrid<T>({
  data,
  keyExtractor,
  columns,
  cellWidth,
  rowHeight,
  renderItem,
  onDragStart,
  onSlotChange,
  onDragEnd,
  header,
  contentContainerStyle,
  bottomInset = 120,
}: SortableGridProps<T>) {
  const {height: windowHeight} = useWindowDimensions();
  const ids = data.map(keyExtractor);
  const idsKey = ids.join('|');

  const positions = useSharedValue<Positions>(buildPositions(ids));
  const activeId = useSharedValue<string | null>(null);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const fingerY = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const scrollAtStart = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const viewportHeight = useSharedValue(0);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const [activeKey, setActiveKey] = useState<string | null>(null);

  useEffect(() => {
    positions.value = buildPositions(idsKey ? idsKey.split('|') : []);
  }, [idsKey, positions]);

  const onScroll = useAnimatedScrollHandler(event => {
    scrollY.value = event.contentOffset.y;
  });

  // Auto-scroll while a tile is held near the top or bottom edge.
  useFrameCallback(() => {
    if (activeId.value === null) {
      return;
    }
    const bottomEdge = windowHeight - bottomInset - EDGE_ZONE;
    let step = 0;
    if (fingerY.value < EDGE_ZONE) {
      step = -MAX_SCROLL_STEP * (1 - Math.max(fingerY.value, 0) / EDGE_ZONE);
    } else if (fingerY.value > bottomEdge) {
      step = MAX_SCROLL_STEP * Math.min((fingerY.value - bottomEdge) / EDGE_ZONE, 1);
    }
    if (step === 0) {
      return;
    }
    const maxScroll = Math.max(contentHeight.value - viewportHeight.value, 0);
    const nextScroll = Math.min(Math.max(scrollY.value + step, 0), maxScroll);
    if (nextScroll === scrollY.value) {
      return;
    }
    scrollTo(scrollRef, 0, nextScroll, false);
    scrollY.value = nextScroll;
    dragY.value += step;
  });

  const handleStart = useCallback(
    (id: string) => {
      setActiveKey(id);
      onDragStart?.();
    },
    [onDragStart],
  );

  const handleSlotChange = useCallback(() => {
    onSlotChange?.();
  }, [onSlotChange]);

  const handleEnd = useCallback(() => {
    setActiveKey(null);
    const current = positions.value;
    const ordered = Object.keys(current).sort((a, b) => current[a] - current[b]);
    onDragEnd(ordered);
  }, [onDragEnd, positions]);

  const rows = Math.ceil(data.length / columns);

  return (
    <Animated.ScrollView
      ref={scrollRef}
      onScroll={onScroll}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={contentContainerStyle}
      onLayout={(event: LayoutChangeEvent) => {
        viewportHeight.value = event.nativeEvent.layout.height;
      }}
      onContentSizeChange={(_, height) => {
        contentHeight.value = height;
      }}>
      {header}
      <View style={{height: rows * rowHeight, width: columns * cellWidth}}>
        {data.map((item, index) => {
          const id = keyExtractor(item);
          return (
            <SortableItem
              key={id}
              id={id}
              index={index}
              columns={columns}
              cellWidth={cellWidth}
              rowHeight={rowHeight}
              count={data.length}
              positions={positions}
              activeId={activeId}
              dragX={dragX}
              dragY={dragY}
              fingerY={fingerY}
              scrollY={scrollY}
              scrollAtStart={scrollAtStart}
              onStart={handleStart}
              onSlotChange={handleSlotChange}
              onEnd={handleEnd}>
              {renderItem(item, {isActive: activeKey === id})}
            </SortableItem>
          );
        })}
      </View>
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  cell: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});
