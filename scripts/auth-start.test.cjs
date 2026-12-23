/* global __dirname */
// Launch behaviour of the real AuthProvider, with only the storage and the server replaced.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test, afterEach } = require('node:test');
const React = require('react');
const { create, act } = require('react-test-renderer');
const ts = require('typescript');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let emit;
let stored;
let cleared = 0;
let retried = 0;
let auth;
let renderer;

const mocks = {
  '@/lib/supabase': {
    readStoredSession: () => stored,
    supabase: { auth: { onAuthStateChange: (listener) => {
      emit = listener;
      return { data: { subscription: { unsubscribe() {} } } };
    } } },
  },
  '@/lib/queryClient': {
    clearQueryCache: async () => { cleared++; },
    retryFailedQueries: async () => { retried++; },
  },
};
const source = readFileSync(join(__dirname, '../src/lib/auth.tsx'), 'utf8');
const output = ts.transpileModule(source, { fileName: 'auth.tsx', compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
} }).outputText;
const module_ = { exports: {} };
new Function('require', 'module', 'exports', output)((name) => mocks[name] ?? require(name), module_, module_.exports);
const { AuthProvider, useAuth } = module_.exports;

function Probe() {
  const value = useAuth();
  React.useLayoutEffect(() => { auth = value; });
  return null;
}
async function launch(session) {
  cleared = 0;
  retried = 0;
  stored = Promise.resolve(session);
  await act(async () => { renderer = create(React.createElement(AuthProvider, null, React.createElement(Probe))); });
}
const session = (token) => ({ access_token: token, refresh_token: 'r', user: { id: 'user' } });
afterEach(async () => { await act(async () => renderer.unmount()); });

test('opens signed in from the saved session before the server answers', async () => {
  await launch(session('expired'));
  assert.equal(auth.initializing, false);
  assert.equal(auth.userId, 'user');
});

test('being offline at launch does not sign the user out', async () => {
  await launch(session('expired'));
  await act(async () => emit('INITIAL_SESSION', null));
  assert.equal(auth.userId, 'user');
  assert.equal(cleared, 0);
  await act(async () => emit('TOKEN_REFRESHED', session('fresh')));
  assert.equal(auth.session.access_token, 'fresh');
  assert.equal(retried, 1);
});

test('a rejected or ended session signs out and removes the saved data', async () => {
  await launch(session('revoked'));
  await act(async () => emit('SIGNED_OUT', null));
  assert.equal(auth.userId, null);
  assert.equal(cleared, 1);
});

test('a sign-out that arrives before storage answers is not undone by the old session', async () => {
  let answer;
  stored = null;
  await launch(null);
  await act(async () => renderer.unmount());
  stored = new Promise((resolve) => { answer = resolve; });
  await act(async () => { renderer = create(React.createElement(AuthProvider, null, React.createElement(Probe))); });
  await act(async () => emit('SIGNED_OUT', null));
  await act(async () => answer(session('old')));
  assert.equal(auth.userId, null);
});

test('with no saved session the login screen is not held up', async () => {
  await launch(null);
  assert.equal(auth.initializing, false);
  assert.equal(auth.userId, null);
});
