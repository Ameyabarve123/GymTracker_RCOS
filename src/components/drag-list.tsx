import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode, useLayoutEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme';

/** Rows without a `dragLabel` (such as section headings) stay put, but others can move past them. */
export type DragItem = { key: string; dragLabel?: string };

type Place = { y: number; height: number };
type Shared = {
  /** Index of the row being dragged, or -1. */
  from: SharedValue<number>;
  /** Index where it would land right now. */
  to: SharedValue<number>;
  offset: SharedValue<number>;
  /** Where each row was laid out, by key. */
  places: SharedValue<Record<string, Place>>;
};

const MOVE = { duration: 160 };

/**
 * A short list whose rows can be dragged by their handle. The rest of the row stays free for taps
 * and scrolling. Movement runs on the UI thread, and the new order is reported once, on release.
 */
export function DragList<T extends DragItem>({ items, renderRow, onMove, firstIndex = 0, disabled = false }: {
  items: T[];
  /** `handle` is the drag handle to place in the row, or null when the row cannot move. */
  renderRow: (item: T, handle: ReactNode, index: number) => ReactNode;
  onMove: (from: number, to: number) => void;
  /** Rows never move above this index. */
  firstIndex?: number;
  disabled?: boolean;
}) {
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const offset = useSharedValue(0);
  const places = useSharedValue<Record<string, Place>>({});
  const shared = useMemo<Shared>(() => ({ from, to, offset, places }), [from, to, offset, places]);

  // Show the new order right away. It is dropped as soon as the parent sends its own new list.
  const [moved, setMoved] = useState<{ base: T[]; items: T[] } | null>(null);
  const shown = moved && moved.base === items ? moved.items : items;

  const keys: string[] = [];
  for (const item of shown) keys.push(item.key);
  const order = keys.join('|');

  // Once the rows are drawn in their new order, the drag offsets are no longer needed.
  useLayoutEffect(() => {
    from.set(-1);
    to.set(-1);
    offset.set(0);
  }, [order, from, to, offset]);

  function move(start: number, end: number) {
    if (end < firstIndex || end >= shown.length || start === end) {
      from.set(-1);
      return;
    }
    const next = [...shown];
    const [item] = next.splice(start, 1);
    next.splice(end, 0, item);
    setMoved({ base: items, items: next });
    onMove(start, end);
  }

  return (
    <View>
      {shown.map((item, index) => (
        <DragRow key={item.key} id={item.key} index={index} keys={keys} shared={shared}>
          {renderRow(
            item,
            item.dragLabel && !disabled ? (
              <Handle label={item.dragLabel} index={index} keys={keys} firstIndex={firstIndex} shared={shared} onMove={move} />
            ) : null,
            index,
          )}
        </DragRow>
      ))}
    </View>
  );
}

function DragRow({ id, index, keys, shared, children }: {
  id: string;
  index: number;
  keys: string[];
  shared: Shared;
  children: ReactNode;
}) {
  const { from, to, offset, places } = shared;
  const style = useAnimatedStyle(() => {
    const start = from.get();
    if (start < 0) return { transform: [{ translateY: 0 }], zIndex: 0, elevation: 0, opacity: 1 };
    if (start === index) return { transform: [{ translateY: offset.get() }], zIndex: 10, elevation: 8, opacity: 0.96 };
    const end = to.get();
    const height = places.get()[keys[start]]?.height ?? 0;
    let shift = 0;
    if (index > start && index <= end) shift = -height;
    else if (index < start && index >= end) shift = height;
    return { transform: [{ translateY: withTiming(shift, MOVE) }], zIndex: 0, elevation: 0, opacity: 1 };
  });

  return (
    <Animated.View
      onLayout={(event) => {
        const { y, height } = event.nativeEvent.layout;
        places.set({ ...places.get(), [id]: { y, height } });
      }}
      style={style}>
      {children}
    </Animated.View>
  );
}

function Handle({ label, index, keys, firstIndex, shared, onMove }: {
  label: string;
  index: number;
  keys: string[];
  firstIndex: number;
  shared: Shared;
  onMove: (from: number, to: number) => void;
}) {
  const theme = useTheme();
  const { from, to, offset, places } = shared;

  const pan = Gesture.Pan()
    // Claims the touch before the page starts scrolling, and before a sideways tab swipe.
    .activeOffsetY([-4, 4])
    .onStart(() => {
      'worklet';
      offset.set(0);
      to.set(index);
      from.set(index);
    })
    .onUpdate((event) => {
      'worklet';
      const all = places.get();
      const own = all[keys[index]];
      if (!own) return;
      const top = own.y + event.translationY;
      const bottom = top + own.height;
      let target = index;
      // A row makes way once the dragged edge passes its middle, whatever the heights are.
      while (target < keys.length - 1) {
        const next = all[keys[target + 1]];
        if (!next || bottom < next.y + next.height / 2) break;
        target += 1;
      }
      while (target > firstIndex) {
        const previous = all[keys[target - 1]];
        if (target > index || !previous || top > previous.y + previous.height / 2) break;
        target -= 1;
      }
      offset.set(event.translationY);
      to.set(target);
    })
    .onEnd(() => {
      'worklet';
      const all = places.get();
      const own = all[keys[index]];
      const target = to.get();
      const there = all[keys[target]];
      let rest = 0;
      if (own && there && target > index) rest = there.y + there.height - (own.y + own.height);
      else if (own && there && target < index) rest = there.y - own.y;
      offset.set(
        withTiming(rest, MOVE, () => {
          runOnJS(onMove)(index, target);
        }),
      );
    })
    .onFinalize((_event, success) => {
      'worklet';
      // Interrupted, for example by a phone call: put everything back.
      if (!success && from.get() === index) from.set(-1);
    });

  return (
    <GestureDetector gesture={pan}>
      <View
        collapsable={false}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`Move ${label}`}
        accessibilityHint="Drag up or down to change the order"
        accessibilityActions={[
          { name: 'moveUp', label: 'Move up' },
          { name: 'moveDown', label: 'Move down' },
        ]}
        onAccessibilityAction={(event) => onMove(index, event.nativeEvent.actionName === 'moveUp' ? index - 1 : index + 1)}
        style={styles.handle}>
        <Ionicons name="reorder-two" size={22} color={theme.muted} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  handle: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
});
