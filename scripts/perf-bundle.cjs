/* eslint-disable no-extend-native -- counts the slow language calls */
// Runs a real Android release bundle in Node and measures what opening and using the app costs.
// The app, React Native's JavaScript, React and the router are the ones that ship. The phone's
// native side and the server are stand-ins, so this measures JavaScript only, on this computer.
//
//   npx expo export:embed --platform android --dev false --bytecode false --minify false \
//     --entry-file node_modules/expo-router/entry.js --bundle-output /tmp/app.js --assets-dest /tmp/app-assets
//   node --jitless scripts/perf-bundle.cjs /tmp/app.js
//
// Bundle with EXPO_PUBLIC_SUPABASE_URL=https://bench.supabase.co and any EXPO_PUBLIC_SUPABASE_ANON_KEY.
// --jitless makes Node interpret the code, as Hermes does on a phone.
const fs = require('node:fs');
const vm = require('node:vm');

const [bundlePath] = process.argv.slice(2);
const verbose = process.argv.includes('--verbose');
const node = { process, performance, setTimeout, Promise };
const wait = (ms) => new node.Promise((done) => node.setTimeout(done, ms));
const log = (text) => fs.writeSync(1, `${text}\n`);
const g = globalThis;

// ---- Data: an account with a normal amount of history ----
const LATENCY = 60;
const now = new Date();
const pad = (value) => String(value).padStart(2, '0');
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const details = { fiber: 4, sugar: 12, sodium: 340, saturated_fat: 3, cholesterol: 20 };
const food = (n, name) => ({ id: uuid(n), user_id: 'user', name, calories: 100 + (n % 700), protein: n % 50, carbs: n % 90,
  fats: n % 30, photo_url: null, details });
const saved = [];
for (let i = 0; i < 200; i++) saved.push({ ...food(1000 + i, `${String.fromCharCode(65 + ((i * 7) % 26))} saved meal ${i}`), created_at: now.toISOString() });
const meals = [];
for (let i = 0; i < 12; i++) {
  meals.push({ ...food(i, `Food ${i}`), daily_log_id: 'log', meal_type: ['breakfast', 'lunch', 'dinner', 'snack'][i % 4],
    logged_at: new Date(now.getTime() - i * 60000).toISOString(), quantity: 1, position: null });
}
const exercises = [];
for (let i = 0; i < 120; i++) exercises.push({ id: uuid(5000 + i), name: `Exercise ${i}`, muscle_group: 'push', created_by: null, created_at: now.toISOString() });
const presets = [];
for (let i = 0; i < 6; i++) {
  presets.push({ id: uuid(6000 + i), user_id: 'user', name: `Routine ${i}`, created_at: now.toISOString(),
    preset_exercises: exercises.slice(i, i + 6).map((exercise, index) => ({ id: uuid(6100 + i * 10 + index), preset_id: uuid(6000 + i),
      exercise_id: exercise.id, order_index: index, target_sets: 3, target_reps: 8, exercise })) });
}
const workout = { id: uuid(7000), user_id: 'user', preset_id: null, name: 'Push', workout_date: today, notes: null, created_at: now.toISOString(), revision: 1,
  workout_exercises: exercises.slice(0, 8).map((exercise, index) => ({ id: uuid(7100 + index), workout_id: uuid(7000), exercise_id: exercise.id,
    order_index: index, exercise, exercise_sets: [1, 2, 3, 4].map((n) => ({ id: uuid(7200 + index * 10 + n), workout_exercise_id: uuid(7100 + index),
      set_number: n, reps: 8, weight: 100, is_dropset: false, order_index: n })) })) };
const profile = { id: 'user', username: 'sam', is_private: true, avatar_url: null, calorie_goal: 2000, protein_goal: 150, carbs_goal: 200,
  fats_goal: 65, current_streak: 3, longest_streak: 9, last_active_date: today, created_at: '2026-01-01T00:00:00Z' };

const requests = [];
function answer(table, params) {
  if (table === 'profiles') return profile;
  if (table === 'daily_logs') return { id: 'log', log_date: today, meals };
  if (table === 'saved_meals') return saved;
  if (table === 'meals') return meals;
  if (table === 'exercises') return exercises;
  if (table === 'presets') return presets;
  if (table === 'workouts') return params.get('select') === 'workout_date' ? [{ workout_date: today }] : [workout];
  return [];
}
/** Node's own Headers needs WebAssembly, which --jitless turns off. */
class SimpleHeaders {
  constructor(init) {
    this.map = new Map();
    const entries = init instanceof SimpleHeaders ? init.map : Array.isArray(init) ? init : Object.entries(init ?? {});
    for (const [name, value] of entries) this.set(name, value);
  }
  get(name) { return this.map.get(name.toLowerCase()) ?? null; }
  has(name) { return this.map.has(name.toLowerCase()); }
  set(name, value) { this.map.set(name.toLowerCase(), String(value)); }
  append(name, value) { this.set(name, value); }
  delete(name) { this.map.delete(name.toLowerCase()); }
  forEach(callback) { this.map.forEach((value, name) => callback(value, name)); }
  entries() { return this.map.entries(); }
  [Symbol.iterator]() { return this.map.entries(); }
}
async function fakeFetch(input, init = {}) {
  const url = new URL(typeof input === 'string' ? input : input.url ?? input.href);
  const method = init.method ?? 'GET';
  const table = url.pathname.split('/').pop();
  requests.push(`${method} ${table}`);
  await wait(LATENCY);
  const object = String(new SimpleHeaders(init.headers).get('Accept')).includes('object');
  const data = answer(table, url.searchParams);
  const body = method === 'GET' ? JSON.stringify(object || !Array.isArray(data) ? (Array.isArray(data) ? data[0] : object ? data : [data]) : data) : '';
  return { ok: true, status: method === 'GET' ? 200 : 204, statusText: '', headers: new SimpleHeaders({ 'content-type': 'application/json' }), text: async () => body };
}

// ---- The phone's storage ----
let written = 0;
let read = 0;
const disk = new Map([['sb-bench-auth-token', JSON.stringify({ access_token: 'a.b.c', refresh_token: 'r', expires_at: 4102444800, token_type: 'bearer', user: { id: 'user' } })]]);
if (process.env.PERF_DISK && fs.existsSync(process.env.PERF_DISK)) {
  for (const [key, value] of JSON.parse(fs.readFileSync(process.env.PERF_DISK, 'utf8'))) disk.set(key, value);
}
/** Fills the storage the way versions up to 1.2 left it after this many days of use. */
function fillStorage(days) {
  const queries = [];
  const add = (queryKey, data, age) => {
    const at = now.getTime() - age * 86400000 - 600000;
    queries.push({ queryKey, queryHash: JSON.stringify(queryKey), state: { data, dataUpdateCount: 1, dataUpdatedAt: at, error: null, errorUpdateCount: 0,
      errorUpdatedAt: 0, fetchFailureCount: 0, fetchFailureReason: null, fetchMeta: null, isInvalidated: false, status: 'success', fetchStatus: 'idle' } });
  };
  const totals = { calories: 1200, protein: 66, carbs: 66, fats: 66 };
  for (let age = 0; age < days; age++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - age);
    const key = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    add(['daily-log', 'user', key], { dateKey: key, logId: 'log', meals, totals }, age);
    if (age % 2 === 0) add(['workout-day', 'user', key], [{ ...workout, workout_date: key }], age);
  }
  add(['profile', 'user'], profile, 0);
  add(['saved-meals', 'user'], saved, 0);
  add(['recent-meals', 'user'], meals.slice(0, 10), 0);
  add(['exercises', 'user'], exercises, 0);
  add(['presets', 'user'], presets, 0);
  disk.set('gymtracker-query-cache', JSON.stringify({ buster: '1', timestamp: now.getTime() - 600000, clientState: { mutations: [], queries } }));
}
const usedDays = Number(process.argv.find((arg) => arg.startsWith('--days='))?.slice(7) ?? 0);
if (usedDays > 0 && !fs.existsSync(process.env.PERF_DISK ?? '')) fillStorage(usedDays);
const storage = {
  getConstants: () => ({}),
  multiGet: (keys, done) => setImmediate(() => done(null, keys.map((key) => {
    read += disk.get(key)?.length ?? 0;
    return [key, disk.get(key) ?? null];
  }))),
  multiSet: (pairs, done) => setImmediate(() => { for (const [key, value] of pairs) { written += value.length; disk.set(key, value); } done(null); }),
  multiRemove: (keys, done) => setImmediate(() => { for (const key of keys) disk.delete(key); done(null); }),
  getAllKeys: (done) => setImmediate(() => done(null, [...disk.keys()])),
};

// ---- The phone's native modules ----
const metrics = { insets: { top: 24, left: 0, right: 0, bottom: 16 }, frame: { x: 0, y: 0, width: 360, height: 780 } };
const pixels = { width: 1080, height: 2340, scale: 3, fontScale: 1, densityDpi: 480 };
const constants = new Proxy({ Dimensions: { windowPhysicalPixels: pixels, screenPhysicalPixels: pixels }, initialWindowMetrics: metrics,
  reactNativeVersion: { major: 0, minor: 88, patch: 1 }, [Symbol.toPrimitive]: () => '' }, {});
const missing = /DevLauncher|ExpoUpdates|DevMenu|Observe|AppMetrics/;
function nativeModule(name) {
  if (/AsyncStorage|AsyncSQLite|PlatformLocalStorage/.test(String(name))) return storage;
  if (missing.test(String(name))) return null;
  return new Proxy({}, { get(_target, key) {
    if (key === 'then') return undefined;
    if (key === 'getConstants') return () => constants;
    if (key === 'now') return () => node.performance.now();
    return () => undefined;
  } });
}
const views = new Map(); // Newest view for each accessibility label or placeholder.
const texts = new Map(); // Newest view for each piece of text.
const drawn = new Set();
let created = 0;
let updated = 0;
let dispatch;
const note = (props, instance) => {
  if (props?.text) { drawn.add(props.text); texts.set(props.text, instance); }
  const name = props?.accessibilityLabel ?? props?.placeholder;
  if (name) views.set(name, instance);
};
const fabric = {
  registerEventHandler: (handler) => { dispatch = handler; },
  createNode(_tag, name, _root, props, instance) {
    created++;
    note(props, instance);
    if (name === 'RNCSafeAreaProvider') node.setTimeout(() => dispatch(instance, 'topInsetsChange', metrics), 0);
    return { name, instance };
  },
  createChildSet: () => [],
  unstable_getCurrentEventPriority: () => 32,
  unstable_DefaultEventPriority: 32, unstable_DiscreteEventPriority: 2, unstable_ContinuousEventPriority: 8, unstable_IdleEventPriority: 268435456,
};
function clone(source, props) {
  updated++;
  note(props, source.instance);
  return { ...source };
}
for (const name of ['cloneNodeWithNewProps', 'cloneNodeWithNewChildrenAndProps']) fabric[name] = (source, a, b) => clone(source, b ?? a);
for (const name of ['cloneNode', 'cloneNodeWithNewChildren']) fabric[name] = (source) => ({ ...source });

class Emitter { addListener() { return { remove() {} }; } removeAllListeners() {} removeListener() {} emit() {} listenerCount() { return 0; } }
const expoModule = () => new Proxy(new Emitter(), { get(target, key) {
  if (key in target) return target[key];
  if (key === 'manifest') return JSON.stringify({ name: 'GymTracker', slug: 'gymtracker', scheme: 'gymtracker', extra: { router: {} } });
  if (key === 'then' || /Constants$|statusBarHeight|systemFonts/.test(String(key))) return undefined;
  if (/^[A-Z]/.test(String(key))) return class extends Emitter {};
  return () => undefined;
} });

const errors = [];
process.on('uncaughtException', (error) => {
  // Parts of Node itself that --jitless turns off. The app does not use them.
  if (!String(error).includes('WebAssembly')) errors.push(error);
});
const callable = {};
const worklets = (result) => new Proxy({}, { get: (_target, key) => (typeof key === 'string' ? result : undefined) });
Object.assign(g, {
  window: g, self: g, global: g, RN$Bridgeless: true,
  __turboModuleProxy: nativeModule,
  nativeModuleProxy: new Proxy({}, { get: (_target, key) => nativeModule(key) }),
  nativeFabricUIManager: new Proxy(fabric, { get: (target, key) => (key in target ? target[key] : () => undefined) }),
  RN$registerCallableModule: (name, factory) => { callable[name] = factory; },
  nativeLoggingHook: (message, level) => { if (verbose || level > 2) log(`LOG ${String(message).slice(0, 600)}`); },
  nativePerformanceNow: () => node.performance.now(),
  HermesInternal: { hasPromise: () => true, enablePromiseRejectionTracker() {}, getRuntimeProperties: () => ({}) },
  __workletsModuleProxy: worklets(() => ({})),
  __reanimatedModuleProxy: worklets(() => 1),
  expo: { EventEmitter: Emitter, SharedObject: class extends Emitter {}, SharedRef: class extends Emitter {}, NativeModule: class extends Emitter {},
    uuidv4: () => 'id', uuidv5: () => 'id', getViewConfig: () => ({ validAttributes: {}, directEventTypes: {} }),
    modules: new Proxy({}, { has: () => true, get: (_target, key) => (typeof key === 'string' && !missing.test(key) ? expoModule() : undefined) }) },
});
// React Native replaces these with ones backed by native code. Keep Node's.
const kept = { queueMicrotask, setTimeout, setImmediate, fetch: fakeFetch, Headers: SimpleHeaders, Response: class {}, URL, URLSearchParams,
  requestAnimationFrame: (callback) => node.setTimeout(() => callback(node.performance.now()), 16), cancelAnimationFrame() {} };
const { defineProperty } = Object;
for (const [name, value] of Object.entries(kept)) defineProperty(g, name, { get: () => value, set() {}, configurable: true });
Object.defineProperty = (target, name, descriptor) => (target === g && Object.hasOwn(kept, name) ? target : defineProperty(target, name, descriptor));

// ---- Counting ----
const intl = { formatters: 0, normalize: 0 };
const toLocaleString = Number.prototype.toLocaleString;
Number.prototype.toLocaleString = function count(...args) { intl.formatters++; return toLocaleString.apply(this, args); };
const { NumberFormat } = Intl;
Intl.NumberFormat = new Proxy(NumberFormat, { construct(target, args) { intl.formatters++; return new target(...args); } });
const { normalize } = String.prototype;
String.prototype.normalize = function count(form) { intl.normalize++; return normalize.call(this, form); };

const modules = new Set();
g.__moduleRan = (id) => modules.add(id);
g.__moduleError = (error) => errors.push(error);
const source = fs.readFileSync(bundlePath, 'utf8')
  .replace('factory(global, metroRequire', 'globalThis.__moduleRan(moduleId);factory(global, metroRequire')
  .replace('global.ErrorUtils.reportFatalError(e);', 'globalThis.__moduleError(e);');
const total = source.match(/^__d\(/gm).length;
const script = new vm.Script(source, { filename: 'bundle.js' });
const { process: proc } = node;
delete g.process;

async function until(text, limit = 8000) {
  const end = node.performance.now() + limit;
  while (!drawn.has(text)) {
    if (node.performance.now() > end) throw new Error(`Never drew "${text}"`);
    await wait(2);
  }
}
/** Runs an action and waits until everything it caused is done. CPU time leaves out the waiting. */
async function cost(action, settle = 350) {
  const before = { cpu: proc.cpuUsage(), created, updated, written, requests: requests.length, modules: modules.size, ...intl };
  const start = node.performance.now();
  const shown = await action();
  const time = node.performance.now() - start;
  await wait(settle);
  const cpu = proc.cpuUsage(before.cpu);
  return { shownMs: shown === undefined ? undefined : Math.round(time), cpuMs: Math.round((cpu.user + cpu.system) / 100) / 10, views: created - before.created + updated - before.updated,
    modules: modules.size - before.modules, requests: requests.length - before.requests, savedKB: Math.round((written - before.written) / 1024),
    numberFormatters: intl.formatters - before.formatters, normalize: intl.normalize - before.normalize };
}
/** The middle one of nine runs, so one pause for garbage collection does not decide the result. */
async function median(action) {
  const runs = [];
  for (let i = 0; i < 9; i++) runs.push(await cost(async () => { action(); }, 250));
  return runs.sort((a, b) => a.cpuMs - b.cpuMs)[4];
}
function send(name, type, payload = {}) {
  const instance = views.get(name);
  if (!instance) throw new Error(`No view called "${name}". There are: ${[...views.keys()].join(', ')}`);
  dispatch(instance, type, payload);
}
const press = (name) => send(name, 'topClick');
/** Presses the button around a piece of text. */
function pressText(text) {
  let fiber = texts.get(text);
  while (fiber && typeof fiber.memoizedProps?.onClick !== 'function') fiber = fiber.return;
  if (!fiber) throw new Error(`No button around "${text}"`);
  dispatch(fiber, 'topClick', {});
}
let eventCount = 0;
const type = (name, text) => send(name, 'topChange', { text, eventCount: ++eventCount, target: 1 });
async function openTab(name, text) {
  press(name);
  await until(text);
  return true;
}

async function main() {
  const results = {};
  const cpu = proc.cpuUsage();
  const start = node.performance.now();
  script.runInThisContext();
  callable.AppRegistry().runApplication('main', { rootTag: 11, initialProps: {}, fabric: true, concurrentRoot: true });
  await until('Eaten today');
  const used = proc.cpuUsage(cpu);
  results.launch = { homeMs: Math.round(node.performance.now() - start), cpuMs: Math.round((used.user + used.system) / 1000), modules: modules.size, of: total, requests: requests.length, readKB: Math.round(read / 1024) };
  await wait(3000);
  results.launch.requestsAfter3s = requests.length;
  if (!proc.argv.includes('--launch')) {
    results.openFood = await cost(() => openTab('Food', 'Snacks'));
    results.openWorkouts = await cost(() => openTab('Workouts', 'Your routines'));
    results.openProfile = await cost(() => openTab('Profile', 'Daily goals'));
    results.backToFood = await cost(() => { press('Food'); }, 700);
    await wait(1200);
    results.plusOnce = await median(() => press('One more Food 1'));
    await wait(1200);
    const savedBefore = written;
    press('One more Food 1');
    await wait(1800);
    results.savedPerChangeKB = Math.round((written - savedBefore) / 102.4) / 10;
    results.plusTenFast = await cost(async () => {
      for (let i = 0; i < 10; i++) { press('One more Food 2'); await wait(30); }
    }, 2500);
    press('Home');
    await wait(600);
    results.openWorkout = await cost(async () => { press("Open today's workout"); await until('Add exercise'); return true; }, 600);
    let reps = 10;
    results.typeReps = await median(() => type('Set 1 reps', String(reps++)));
    press('Back (saves changes)');
    await wait(800);
    results.openLogMeal = await cost(async () => { pressText('Log a meal'); await until('Type it in'); return true; }, 600);
    press('Close');
    await wait(400);
    press('Food');
    await wait(500);
    results.openSaved = await cost(async () => { pressText('Saved meals'); await until('A'); return true; }, 600);
    let search = '';
    results.searchLetter = await median(() => type('Search saved meals', (search += 'saved meal'[search.length] ?? '1')));
    if (proc.argv.includes('--labels')) log([...views.keys()].join(' | '));
  }
  if (proc.env.PERF_DISK) fs.writeFileSync(proc.env.PERF_DISK, JSON.stringify([...disk]));
  results.disk = { keys: disk.size, KB: Math.round([...disk.values()].reduce((sum, value) => sum + value.length, 0) / 1024) };
  return results;
}

main().then((results) => { log(JSON.stringify(results, null, 1).replace(/\n {2}/g, ' ')); }, (error) => log(String(error.stack)))
  .then(() => {
    const seen = new Set(errors.map((error) => String(error?.stack ?? error).slice(0, 700)));
    for (const text of [...seen].slice(0, 3)) log(`ERROR ${text}`);
    proc.exit(seen.size > 0 ? 1 : 0);
  });
