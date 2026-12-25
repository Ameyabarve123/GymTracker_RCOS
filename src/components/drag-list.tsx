import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  type AnimatedRef,
  measure,
  runOnJS,
  scrollTo,
  type SharedValue,
  useAnimatedRef,
  useAnimatedStyle,
  useFrameCallback,
  useScrollOffset,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme';

/** Rows without a `dragLabel` are section headings: they stay put, and other rows can move between sections. */
export type DragItem = { key: string; dragLabel?: string };

type Place = { y: number; height: number };
/** What a gesture needs to know about the rows: their keys in order, and which are headings. */
type Rows = { keys: string[]; headings: boolean[]; firstIndex: number };
/** The finger while a row is held: how far it moved, and where it is on the screen. */
type Finger = { moved: number; screenY: number };
type Shared = {
  /** Index of the row being dragged, or -1. */
  from: SharedValue<number>;
  /** Index where it would land right now. */
  to: SharedValue<number>;
  offset: SharedValue<number>;
  /** How tall each row is, by key. */
  heights: SharedValue<Record<string, number>>;
  /** Null when no row is held. */
  finger: SharedValue<Finger | null>;
  /** How far the page is scrolled now, and was when the drag began. */
  scrolled: SharedValue<number>;
  scrolledAtStart: SharedValue<number>;
  /** Where in the list the finger took hold of the row. */
  grabbedAt: SharedValue<number>;
};

const MOVE = { duration: 160 };
/** Holding a row this close to the top or bottom of the page scrolls it, faster nearer the edge. */
const EDGE = 90;
const MAX_SCROLL_PER_MS = 0.8;

/**
 * Made from plain text, so React Compiler returns the same object until a row is added, removed or
 * moved. Handles then keep their gesture instead of rebuilding it on every tap and every letter.
 */
function describeRows(order: string, headingMarks: string, firstIndex: number): Rows {
  const headings: boolean[] = [];
  for (const mark of headingMarks) headings.push(mark === '1');
  return { keys: order.split('|'), headings, firstIndex };
}

/** Rows sit directly under each other, so their heights say where they are. */
function placeRows(keys: string[], heights: Record<string, number>): Place[] {
  'worklet';
  const places: Place[] = [];
  let y = 0;
  for (const key of keys) {
    const height = heights[key] ?? 0;
    places.push({ y, height });
    y += height;
  }
  return places;
}

/** Keeps the held row under the finger and works out where it would land. */
function followFinger(shared: Shared, { keys, headings, firstIndex }: Rows) {
  'worklet';
  const index = shared.from.get();
  const finger = shared.finger.get();
  const all = placeRows(keys, shared.heights.get());
  const own = all[index];
  if (!finger || !own) return;
  const distance = finger.moved + shared.scrolled.get() - shared.scrolledAtStart.get();
  const top = own.y + distance;
  const bottom = top + own.height;

  // A row makes way once the dragged edge passes its middle, whatever the heights are.
  let target = index;
  while (target < all.length - 1 && bottom >= all[target + 1].y + all[target + 1].height / 2) target += 1;
  if (target === index) {
    while (target > firstIndex && top <= all[target - 1].y + all[target - 1].height / 2) target -= 1;
  }

  // The section is always the one under the finger, even when the row is taller than the section.
  const fingerY = shared.grabbedAt.get() + distance;
  let heading = -1;
  let next = all.length;
  for (let i = 0; i < all.length; i++) {
    if (!headings[i]) continue;
    if (heading >= 0 && all[i].y > fingerY) {
      next = i;
      break;
    }
    heading = i;
  }
  if (heading >= 0) {
    // Rows below the held one move up by one place when it leaves.
    const first = heading < index ? heading + 1 : heading;
    const last = next <= index ? next : next - 1;
    target = Math.max(first, Math.min(last, target));
  }

  shared.offset.set(distance);
  shared.to.set(target);
}

/**
 * A short list whose rows can be dragged by their handle. The rest of the row stays free for taps
 * and scrolling. Movement runs on the UI thread, and the new order is reported once, on release.
 */
export function DragList<T extends DragItem>({ items, renderRow, onMove, firstIndex = 0, disabled = false, scrollRef }: {
  items: T[];
  /** `handle` is the drag handle to place in the row, or null when the row cannot move. */
  renderRow: (item: T, handle: ReactNode, index: number) => ReactNode;
  onMove: (from: number, to: number) => void;
  /** Rows never move above this index. */
  firstIndex?: number;
  disabled?: boolean;
  /** The page around the list. When given, it scrolls while a row is held near its top or bottom. */
  scrollRef?: AnimatedRef<ScrollView>;
}) {
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const offset = useSharedValue(0);
  const heights = useSharedValue<Record<string, number>>({});
  const finger = useSharedValue<Finger | null>(null);
  const scrolled = useScrollOffset(scrollRef ?? null);
  const scrolledAtStart = useSharedValue(0);
  const grabbedAt = useSharedValue(0);
  const listRef = useAnimatedRef<View>();
  const shared = useMemo<Shared>(
    () => ({ from, to, offset, heights, finger, scrolled, scrolledAtStart, grabbedAt }),
    [from, to, offset, heights, finger, scrolled, scrolledAtStart, grabbedAt],
  );

  // Show the new order right away. It is dropped as soon as the parent sends its own new list.
  const [moved, setMoved] = useState<{ base: T[]; items: T[] } | null>(null);
  const shown = moved && moved.base === items ? moved.items : items;

  const keys: string[] = [];
  let headingMarks = '';
  for (const item of shown) {
    keys.push(item.key);
    headingMarks += item.dragLabel ? '0' : '1';
  }
  const order = keys.join('|');
  const rows = describeRows(order, headingMarks, firstIndex);

  // Runs only while a row is held.
  const edgeScroll = useFrameCallback(({ timeSincePreviousFrame }) => {
    'worklet';
    const held = finger.get();
    if (!held || !scrollRef) return;
    const page = measure(scrollRef);
    if (!page) return;
    const above = page.pageY + EDGE - held.screenY;
    const below = held.screenY - (page.pageY + page.height - EDGE);
    const depth = above > 0 ? -above : Math.max(below, 0);
    if (depth !== 0) {
      const speed = Math.max(-1, Math.min(1, depth / EDGE)) * MAX_SCROLL_PER_MS;
      scrollTo(scrollRef, 0, Math.max(0, scrolled.get() + speed * (timeSincePreviousFrame ?? 16)), false);
    }
    followFinger(shared, rows);
  }, false);

  function hold(held: boolean) {
    if (scrollRef) edgeScroll.setActive(held);
  }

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

  // The handles always call the newest version, without being redrawn when it changes.
  const latest = useRef({ hold, move });
  useLayoutEffect(() => {
    latest.current = { hold, move };
  });
  const onHold = useCallback((held: boolean) => latest.current.hold(held), []);
  const onHandleMove = useCallback((start: number, end: number) => latest.current.move(start, end), []);

  return (
    <Animated.View ref={listRef} collapsable={false}>
      {shown.map((item, index) => (
        <DragRow key={item.key} id={item.key} index={index} keys={rows.keys} shared={shared}>
          <RowContent
            item={item}
            index={index}
            renderRow={renderRow as (item: DragItem, handle: ReactNode, index: number) => ReactNode}
            draggable={!!item.dragLabel && !disabled}
            rows={rows}
            listRef={listRef}
            shared={shared}
            onHold={onHold}
            onMove={onHandleMove}
          />
        </DragRow>
      ))}
    </Animated.View>
  );
}

/** Keeps the same handle element between redraws, so a memoized row is only redrawn when it changed. */
function RowContent({ item, index, renderRow, draggable, rows, listRef, shared, onHold, onMove }: {
  item: DragItem;
  index: number;
  renderRow: (item: DragItem, handle: ReactNode, index: number) => ReactNode;
  draggable: boolean;
  rows: Rows;
  listRef: AnimatedRef<View>;
  shared: Shared;
  onHold: (held: boolean) => void;
  onMove: (from: number, to: number) => void;
}) {
  const label = item.dragLabel ?? '';
  const handle = useMemo(
    () => (draggable ? (
      <Handle label={label} index={index} rows={rows} listRef={listRef} shared={shared} onHold={onHold} onMove={onMove} />
    ) : null),
    [draggable, label, index, rows, listRef, shared, onHold, onMove],
  );
  return renderRow(item, handle, index);
}

function DragRow({ id, index, keys, shared, children }: {
  id: string;
  index: number;
  keys: string[];
  shared: Shared;
  children: ReactNode;
}) {
  const { from, to, offset, heights } = shared;
  const style = useAnimatedStyle(() => {
    const start = from.get();
    if (start < 0) return { transform: [{ translateY: 0 }], zIndex: 0, elevation: 0, opacity: 1 };
    if (start === index) return { transform: [{ translateY: offset.get() }], zIndex: 10, elevation: 8, opacity: 0.96 };
    const end = to.get();
    const height = heights.get()[keys[start]] ?? 0;
    let shift = 0;
    if (index > start && index <= end) shift = -height;
    else if (index < start && index >= end) shift = height;
    return { transform: [{ translateY: withTiming(shift, MOVE) }], zIndex: 0, elevation: 0, opacity: 1 };
  });

  return (
    <Animated.View
      onLayout={(event) => {
        const { height } = event.nativeEvent.layout;
        // Changed on the UI thread. Rows report their height in a burst, and on a phone reading the
        // value here returns an old copy, so writing that back would lose the other rows.
        heights.modify((all) => {
          'worklet';
          all[id] = height;
          return all;
        });
      }}
      style={style}>
      {children}
    </Animated.View>
  );
}

function Handle({ label, index, rows, listRef, shared, onHold, onMove }: {
  label: string;
  index: number;
  rows: Rows;
  listRef: AnimatedRef<View>;
  shared: Shared;
  onHold: (held: boolean) => void;
  onMove: (from: number, to: number) => void;
}) {
  const theme = useTheme();
  const { from, to, offset, heights, finger, scrolled, scrolledAtStart, grabbedAt } = shared;

  const pan = Gesture.Pan()
    // Claims the touch before the page starts scrolling, and before a sideways tab swipe.
    .activeOffsetY([-4, 4])
    .onStart((event) => {
      'worklet';
      const own = placeRows(rows.keys, heights.get())[index];
      const list = measure(listRef);
      grabbedAt.set(list ? event.absoluteY - event.translationY - list.pageY : own.y + own.height / 2);
      offset.set(0);
      to.set(index);
      from.set(index);
      scrolledAtStart.set(scrolled.get());
      runOnJS(onHold)(true);
    })
    .onUpdate((event) => {
      'worklet';
      finger.set({ moved: event.translationY, screenY: event.absoluteY });
      followFinger(shared, rows);
    })
    .onEnd(() => {
      'worklet';
      finger.set(null);
      const all = placeRows(rows.keys, heights.get());
      const own = all[index];
      const target = to.get();
      const there = all[target];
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
      finger.set(null);
      runOnJS(onHold)(false);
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
