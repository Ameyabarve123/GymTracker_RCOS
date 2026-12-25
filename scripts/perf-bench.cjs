/* global __dirname */
// Runs the same user actions against the real screens and prints what each one costs.
//   node scripts/perf-bench.cjs                      this checkout
//   node scripts/perf-bench.cjs /path/to/other/copy  another checkout, for a before/after comparison
// The screens, hooks, React Query and React Compiler are real. Native views and the server are
// stand-ins, so compare the counts; this does not measure a phone.
const { readFileSync, existsSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { transformSync } = require('@babel/core');
const ts = require('typescript');
const React = require('react');
const { create, act } = require('react-test-renderer');
const query = require('@tanstack/react-query');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = resolve(process.argv[2] ?? join(__dirname, '..'));
const LATENCY = 100; // Pretend every request takes this many milliseconds.
const MEALS = 200;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

let hostRenders = 0;
const hosts = new Map();
function host(name) {
  if (!hosts.has(name)) {
    const Host = ({ children, ...props }) => {
      hostRenders++;
      return React.createElement(name, props, typeof children === 'function' ? children({}) : children);
    };
    Host.displayName = name;
    hosts.set(name, Host);
  }
  return hosts.get(name);
}

// Draws only the first screenful of rows, as the real virtualized list does.
function SectionList({ sections, renderItem, renderSectionHeader, ListHeaderComponent, initialNumToRender = 10, keyExtractor }) {
  const rows = [];
  let count = 0;
  for (const section of sections) {
    if (count >= initialNumToRender) break;
    rows.push(React.createElement(React.Fragment, { key: section.letter }, renderSectionHeader({ section })));
    for (const item of section.data) {
      if (count >= initialNumToRender) break;
      rows.push(React.createElement(React.Fragment, { key: keyExtractor(item) }, renderItem({ item })));
      count++;
    }
  }
  return React.createElement(React.Fragment, null, ListHeaderComponent, rows);
}

function FlatList({ data, renderItem, ListHeaderComponent, initialNumToRender = 10, keyExtractor }) {
  const rows = [];
  let index = 0;
  for (const item of data) {
    if (index >= initialNumToRender) break;
    rows.push(React.createElement(React.Fragment, { key: keyExtractor(item) }, renderItem({ item, index })));
    index++;
  }
  return React.createElement(React.Fragment, null, ListHeaderComponent, rows);
}

const now = new Date();
const pad = (value) => String(value).padStart(2, '0');
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const meal = (id, name) => ({ id, name, user_id: 'user', daily_log_id: 'log', meal_type: 'lunch', calories: 500, protein: 40,
  carbs: 50, fats: 10, photo_url: null, logged_at: now.toISOString(), created_at: now.toISOString() });
const savedMeals = [];
for (let i = 0; i < MEALS; i++) savedMeals.push(meal(`saved-${i}`, `${String.fromCharCode(65 + (i % 26))} meal ${i}`));
const loggedMeals = [];
for (let i = 0; i < 8; i++) loggedMeals.push(meal(`logged-${i}`, `Logged ${i}`));

let requests = [];
function answer(table, operation) {
  if (operation === 'rpc') return null;
  if (table === 'profiles') return { id: 'user', username: 'sam', is_private: true, calorie_goal: 2000, protein_goal: 150,
    carbs_goal: 200, fats_goal: 65, current_streak: 3, longest_streak: 9, last_active_date: today, created_at: '2026-01-01' };
  if (table === 'daily_logs') return { id: 'log', log_date: today, meals: [...loggedMeals] };
  if (table === 'saved_meals') return operation === 'select' ? savedMeals : meal('saved-new', 'New');
  if (table === 'meals') return operation === 'select' ? [...loggedMeals] : meal('logged-new', 'New meal');
  return [];
}
function builder(table) {
  let operation = 'select';
  let batch = false;
  const chain = new Proxy({}, {
    get(_target, key) {
      if (key === 'then') {
        requests.push(`${operation} ${table}`);
        const result = wait(LATENCY).then(() => {
          const data = answer(table, operation);
          return { data: batch ? [data] : data, error: null };
        });
        return result.then.bind(result);
      }
      return (rows) => {
        // Inserting a list returns a list.
        if (key === 'insert') batch = Array.isArray(rows);
        if (['insert', 'update', 'delete', 'upsert'].includes(key)) operation = key;
        return chain;
      };
    },
  });
  return chain;
}
const supabase = {
  from: builder,
  rpc: (name) => { requests.push(`rpc ${name}`); return wait(LATENCY).then(() => ({ data: null, error: null })); },
};

let closedAt = null;
const router = { back: () => { closedAt = performance.now(); }, push() {}, navigate() {}, replace() {} };
const reactNative = { StyleSheet: { create: (styles) => styles, hairlineWidth: 1, absoluteFill: {} }, SectionList, FlatList,
  Platform: { OS: 'android', select: (options) => options.android ?? options.default }, Alert: { alert() {} },
  Appearance: { setColorScheme() {} }, AppState: { addEventListener: () => ({ remove() {} }) }, useColorScheme: () => 'light',
  Modal: ({ visible, children }) => (visible ? children : null) };
for (const name of ['View', 'Text', 'Pressable', 'TextInput', 'ScrollView', 'RefreshControl', 'ActivityIndicator',
  'KeyboardAvoidingView', 'Switch']) reactNative[name] = host(name);
const Icon = host('Icon');
const mocks = {
  'react-native': reactNative,
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
  'react-native-reanimated': { __esModule: true, default: { ScrollView: reactNative.ScrollView }, useAnimatedRef: () => React.useRef(null) },
  'react-native-svg': { __esModule: true, default: host('Svg'), Path: host('Path') },
  '@expo/vector-icons': { Ionicons: Icon },
  '@expo/vector-icons/Ionicons': { __esModule: true, default: Icon },
  'expo-router': { useRouter: () => router, useLocalSearchParams: () => ({}) },
  'expo-image': { Image: host('Image') },
  'expo-image-picker': {},
  'expo-linear-gradient': { LinearGradient: host('LinearGradient') },
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } },
  // Dragging needs the native gesture system. The rows inside are the real ones.
  '@/components/drag-list': { DragList: ({ items, renderRow }) => {
    const rows = [];
    let index = 0;
    for (const item of items) {
      rows.push(React.createElement(React.Fragment, { key: item.key }, renderRow(item, null, index)));
      index++;
    }
    return rows;
  } },
  '@/lib/auth': { useAuth: () => ({ userId: 'user', signOut() {} }) },
  '@/lib/supabase': { supabase },
  '@/lib/text-recognition': { textRecognitionAvailable: false },
  '@/global.css': {},
};

const loaded = new Map();
function load(path) {
  let filename = path;
  for (const extension of ['', '.tsx', '.ts']) {
    if (/\.tsx?$/.test(path + extension) && existsSync(path + extension)) { filename = path + extension; break; }
  }
  if (loaded.has(filename)) return loaded.get(filename).exports;
  const module = { exports: {} };
  loaded.set(filename, module);
  const compiled = transformSync(readFileSync(filename, 'utf8'), {
    filename, babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] },
    plugins: [['babel-plugin-react-compiler', { panicThreshold: 'none' }]],
  }).code;
  const output = ts.transpileModule(compiled, { fileName: filename, compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText;
  const localRequire = (name) => {
    if (mocks[name]) return mocks[name];
    if (name.startsWith('@/')) return load(join(root, 'src', name.slice(2)));
    if (name.startsWith('.')) return load(resolve(filename, '..', name));
    return require(name);
  };
  new Function('require', 'module', 'exports', output)(localRequire, module, module.exports);
  return module.exports;
}

async function open(...paths) {
  const client = new query.QueryClient({ defaultOptions: { queries: { staleTime: 30000, retry: false, gcTime: Infinity } } });
  const screens = [];
  for (const path of paths) screens.push(React.createElement(load(join(root, 'src/app', path)).default, { key: path }));
  let renderer;
  await act(async () => {
    renderer = create(React.createElement(query.QueryClientProvider, { client }, screens));
  });
  await act(() => wait(LATENCY * 3));
  return renderer;
}
const field = (renderer, props) => renderer.root.findAll((node) => node.type === 'TextInput'
  && Object.entries(props).every(([key, value]) => node.props[key] === value))[0];
const button = (renderer, text) => renderer.root.findAll((node) => node.type === 'Pressable'
  && node.findAll((child) => child.type === 'Text' && [].concat(child.props.children).join('').includes(text)).length > 0)[0];

// The redesigned form opens from a button. Older versions show it right away.
async function openForm(renderer) {
  const typeIt = button(renderer, 'Type it in');
  if (typeIt) await act(async () => { typeIt.props.onPress(); });
}

async function typing(renderer, props) {
  const samples = [];
  for (const text of ['m', 'me', 'mea', 'meal', 'meal ']) {
    hostRenders = 0;
    await act(async () => { field(renderer, props).props.onChangeText(text); });
    samples.push(hostRenders);
  }
  return samples[samples.length - 1];
}

async function main() {
  const results = {};

  let renderer = await open('add-meal.tsx');
  await act(async () => { button(renderer, 'Saved').props.onPress(); });
  if (field(renderer, { placeholder: 'Search your meals' })) {
    results[`Log a Meal: type one search letter (${MEALS} meals)`] = await typing(renderer, { placeholder: 'Search your meals' });
  }
  await openForm(renderer);
  results[`Log a Meal: type one letter of a name (${MEALS} meals)`] = await typing(renderer, { placeholder: 'e.g. Chicken rice bowl' });
  await act(async () => renderer.unmount());

  hostRenders = 0;
  renderer = await open('saved-meals.tsx');
  results[`Saved Meals: open the screen (${MEALS} meals)`] = hostRenders;
  results[`Saved Meals: type one search letter (${MEALS} meals)`] = await typing(renderer, { placeholder: 'Search saved meals' });
  await act(async () => renderer.unmount());

  renderer = await open('(tabs)/profile.tsx');
  results['Profile: type one letter'] = await typing(renderer, { accessibilityLabel: 'Username' });
  await act(async () => renderer.unmount());

  // Home and Nutrition stay mounted behind the form, as they do in the app.
  renderer = await open('(tabs)/index.tsx', '(tabs)/nutrition.tsx', 'add-meal.tsx');
  await openForm(renderer);
  await act(async () => { field(renderer, { placeholder: 'e.g. Chicken rice bowl' }).props.onChangeText('New meal'); });
  requests = [];
  closedAt = null;
  const start = performance.now();
  await act(async () => { (button(renderer, 'Add to') ?? button(renderer, ' kcal to ')).props.onPress(); await wait(LATENCY * 8); });
  results['Add a meal: requests sent'] = requests.length;
  results['Add a meal: round trips before the form closes'] = Math.round((closedAt - start) / LATENCY);
  console.error('add a meal:', requests.join(', '));
  await act(async () => renderer.unmount());

  // Deleting: how many round trips until the row is gone.
  renderer = await open('(tabs)/nutrition.tsx');
  let confirm = null;
  reactNative.Alert.alert = (_title, _message, buttons) => { confirm = buttons[buttons.length - 1].onPress; };
  const row = () => renderer.root.findAll((node) => node.type === 'Pressable'
    && ['Delete Logged 0', 'Remove Logged 0'].includes(node.props.accessibilityLabel));
  // Older versions fold each meal section and ask before deleting. The new one deletes at once and offers Undo.
  if (row().length === 0) await act(async () => { button(renderer, 'Lunch').props.onPress(); });
  requests = [];
  const removed = loggedMeals[0];
  loggedMeals.splice(0, 1);
  const deleteStart = performance.now();
  let goneAt = null;
  await act(async () => { row()[0].props.onPress(); });
  if (confirm) await act(async () => { confirm(); });
  for (let step = 0; step < 100 && goneAt === null; step++) {
    if (row().length === 0) goneAt = performance.now();
    else await act(() => wait(5));
  }
  results['Delete a meal: round trips until it disappears'] = Math.round((goneAt - deleteStart) / LATENCY);
  loggedMeals.unshift(removed);
  await act(() => wait(LATENCY * 3));
  await act(async () => renderer.unmount());

  console.log(JSON.stringify(results, null, 2));
}

main().then(() => process.exit(0), (error) => { console.error(error); process.exit(1); });
