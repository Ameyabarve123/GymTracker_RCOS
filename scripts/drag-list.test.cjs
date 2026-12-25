/* global __dirname */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const React = require('react');
const { create, act } = require('react-test-renderer');
const ts = require('typescript');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Models how shared values work on a phone: writes from React only reach the UI thread later, and
 * until then React reads the old value. The web version hides this, because there writes are instant.
 */
let onUI = false;
let queue = [];
const schedule = (job) => { if (onUI) job(); else queue.push(job); };
function runUI(job) {
  onUI = true;
  try { for (const queued of queue.splice(0)) queued(); job?.(); } finally { onUI = false; }
}
function mutable(initial) {
  let ui = initial;
  let seenByReact = initial;
  return {
    get: () => (onUI ? ui : seenByReact),
    set: (next) => schedule(() => { ui = next; }),
    modify: (change) => schedule(() => { ui = change(ui); }),
    // A frame later, React sees what the UI thread has.
    sync: () => { seenByReact = ui; },
  };
}

const HEAD = 60;
const FOOD = 62;
const CARD = 260;
const LIST_TOP = 300;
const heightOf = (key) => (key.startsWith('card') ? CARD : key.startsWith('food') ? FOOD : HEAD);

let toReact = [];
let pans = {};
let frame = null;
let scrolled;
let page;
const mocks = {
  'react-native': { View: 'View', StyleSheet: { create: (styles) => styles } },
  '@expo/vector-icons/Ionicons': { __esModule: true, default: 'Icon' },
  '@/hooks/use-theme': { useTheme: () => ({ muted: '#777' }) },
  'react-native-gesture-handler': {
    GestureDetector: ({ gesture, children }) => { pans[children.props.accessibilityLabel.slice(5)] = gesture; return children; },
    Gesture: { Pan: () => {
      const pan = {};
      for (const name of ['activeOffsetY', 'onStart', 'onUpdate', 'onEnd', 'onFinalize']) {
        pan[name] = (value) => { pan[`_${name}`] = value; return pan; };
      }
      return pan;
    } },
  },
  'react-native-reanimated': {
    __esModule: true,
    default: { View: 'AnimatedView' },
    useSharedValue: (initial) => React.useState(() => mutable(initial))[0],
    useScrollOffset: () => (scrolled ??= mutable(0)),
    useAnimatedStyle: () => ({}),
    useFrameCallback: (callback) => {
      const active = React.useRef(false);
      frame = () => { if (active.current) callback({ timeSincePreviousFrame: 16 }); };
      return { setActive: (value) => { active.current = value; } };
    },
    withTiming: (value, _config, done) => { done?.(); return value; },
    runOnJS: (fn) => (...args) => { toReact.push(() => fn(...args)); },
    useAnimatedRef: () => React.useState(() => ({ current: null, list: true }))[0],
    measure: (ref) => (ref.list ? { pageY: LIST_TOP } : page),
    scrollTo: (_ref, _x, y) => { scrolled.set(Math.min(y, 1000)); },
  },
};

const { DragList } = (() => {
  const filename = resolve(__dirname, '../src/components/drag-list.tsx');
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), { fileName: filename, compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => mocks[name] ?? require(name), module, module.exports);
  return module.exports;
})();

const flushReact = () => act(async () => { for (const job of toReact.splice(0)) job(); });

/** Draws the Food tab's rows and reports every layout in one burst, as a phone does. */
async function draw(rows, props = {}) {
  toReact = []; queue = []; pans = {}; scrolled = undefined; page = null;
  const moves = [];
  const handles = {};
  let renderer;
  await act(async () => {
    renderer = create(React.createElement(DragList, {
      items: rows.map((key) => (/^(food|card)/.test(key) ? { key, dragLabel: key } : { key })),
      firstIndex: 1,
      onMove: (from, to) => moves.push([from, to]),
      renderRow: (item, handle) => { handles[item.key] = handle; return handle; },
      ...props,
    }));
  });
  let y = 0;
  const views = renderer.root.findAll((node) => node.type === 'AnimatedView' && node.props.onLayout);
  views.forEach((view, index) => {
    const height = heightOf(rows[index]);
    view.props.onLayout({ nativeEvent: { layout: { y, height } } });
    y += height;
  });
  runUI();
  return { moves, rows, pan: null };
}

/** Takes the row by its handle, which sits near the bottom of a card, and moves the finger to `y` in the list. */
async function dragTo(list, key, y, screenY = 400) {
  const top = (name) => list.rows.slice(0, list.rows.indexOf(name)).reduce((sum, row) => sum + heightOf(row), 0);
  const start = top(key) + heightOf(key) - 31;
  const pan = pans[key];
  list.pan = pan;
  const translationY = (typeof y === 'string' ? top(y) + HEAD / 2 : start + y) - start;
  runUI(() => {
    pan._onStart({ absoluteY: LIST_TOP + start, translationY: 0 });
    pan._onUpdate({ translationY, absoluteY: screenY });
  });
  await flushReact();
}
async function drop({ pan }) {
  runUI(() => { pan._onEnd(); pan._onFinalize({}, true); });
  await flushReact();
}

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];
for (const kind of ['food', 'card']) {
  for (const start of MEALS) {
    for (const end of MEALS) {
      if (start === end) continue;
      test(`a ${kind} in ${start} dropped on empty ${end} goes there`, async () => {
        const rows = MEALS.flatMap((meal) => (meal === start ? [meal, kind] : [meal]));
        const list = await draw(rows);
        await dragTo(list, kind, end);
        await drop(list);
        const [[from, to]] = list.moves;
        const next = [...rows];
        next.splice(to, 0, ...next.splice(from, 1));
        assert.equal(next[next.indexOf(kind) - 1], end);
      });
    }
  }
}

test('foods can be put in order inside another meal', async () => {
  const rows = ['breakfast', 'food1', 'food2', 'lunch', 'food3', 'dinner', 'snack'];
  const list = await draw(rows);
  await dragTo(list, 'food3', -(FOOD / 2 + HEAD + 35));
  await drop(list);
  assert.deepEqual(list.moves, [[4, 2]]);
});

test('a list without headings still reorders by its edges', async () => {
  const list = await draw(['food1', 'food2', 'food3'], { firstIndex: 0 });
  await dragTo(list, 'food1', 40);
  await drop(list);
  assert.deepEqual(list.moves, [[0, 1]]);
});

test('a food cannot be dropped above the first meal', async () => {
  const list = await draw(['breakfast', 'lunch', 'food', 'dinner', 'snack']);
  await dragTo(list, 'food', -500);
  await drop(list);
  assert.deepEqual(list.moves, [[2, 1]]);
});

test('a small drag leaves the food where it was', async () => {
  const list = await draw(['breakfast', 'lunch', 'food', 'dinner', 'snack']);
  await dragTo(list, 'food', 10);
  await drop(list);
  assert.deepEqual(list.moves, []);
});

test('holding a food at the edge scrolls the page until a meal further away is reached', async () => {
  const list = await draw(['breakfast', 'food', 'lunch', 'dinner', 'snack'], { scrollRef: { current: {} } });
  page = { pageY: 0, height: 700 };
  await dragTo(list, 'food', 5, 690);
  for (let i = 0; i < 60; i++) runUI(frame);
  await drop(list);
  assert.deepEqual(list.moves, [[1, 4]]);
  // Letting go stops the scrolling.
  let before;
  runUI(() => { before = scrolled.get(); });
  runUI(frame);
  runUI(() => assert.equal(scrolled.get(), before));
});
