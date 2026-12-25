const assert = require('node:assert/strict');
const { test } = require('node:test');
const { QueryClient } = require('@tanstack/react-query');
const { persistQueryClientRestore, persistQueryClientSave } = require('@tanstack/react-query-persist-client');
const { createSplitPersister } = require('../src/lib/split-persister.ts');

const DAY = 24 * 60 * 60 * 1000;
const KEY = 'cache';

function phone(entries = []) {
  const disk = new Map(entries);
  const writes = [];
  return {
    disk,
    writes,
    getAllKeys: async () => [...disk.keys()],
    multiGet: async (keys) => keys.map((key) => [key, disk.get(key) ?? null]),
    multiSet: async (pairs) => { for (const [key, value] of pairs) { writes.push(key); disk.set(key, value); } },
    multiRemove: async (keys) => { for (const key of keys) disk.delete(key); },
  };
}
const persisterFor = (storage) => createSplitPersister({ storage, key: KEY, throttleTime: 5,
  maxAge: ([name]) => (name === 'daily-log' ? 7 * DAY : Infinity) });
const options = (queryClient, persister) => ({ queryClient, persister, buster: '1', maxAge: 7 * DAY,
  dehydrateOptions: { shouldDehydrateQuery: (query) => query.state.data !== undefined } });
const settle = () => new Promise((done) => setTimeout(done, 25));
const client = () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });

test('a change writes only the query that changed, and everything comes back', async () => {
  const storage = phone();
  const persister = persisterFor(storage);
  const qc = client();
  qc.setQueryData(['saved-meals'], [{ id: 'a' }]);
  qc.setQueryData(['daily-log', 'today'], { meals: [] });
  persistQueryClientSave(options(qc, persister));
  await settle();
  storage.writes.length = 0;

  qc.setQueryData(['daily-log', 'today'], { meals: ['eggs'] });
  persistQueryClientSave(options(qc, persister));
  await settle();
  assert.deepEqual(storage.writes, ['cache:query:["daily-log","today"]', 'cache:index']);

  storage.writes.length = 0;
  persistQueryClientSave(options(qc, persister));
  await settle();
  assert.deepEqual(storage.writes, []);

  const next = client();
  await persistQueryClientRestore(options(next, persisterFor(storage)));
  assert.deepEqual(next.getQueryData(['daily-log', 'today']), { meals: ['eggs'] });
  assert.deepEqual(next.getQueryData(['saved-meals']), [{ id: 'a' }]);
  assert.equal(next.getQueryState(['saved-meals']).dataUpdatedAt, qc.getQueryState(['saved-meals']).dataUpdatedAt);
});

test('data saved by version 1.2 is kept, and its old copy is deleted', async () => {
  const old = client();
  old.setQueryData(['saved-meals'], [{ id: 'a' }]);
  let text;
  await persistQueryClientSave(options(old, { persistClient: (saved) => { text = JSON.stringify(saved); } }));
  const storage = phone([[KEY, text]]);
  const persister = persisterFor(storage);
  const qc = client();
  await persistQueryClientRestore(options(qc, persister));
  assert.deepEqual(qc.getQueryData(['saved-meals']), [{ id: 'a' }]);
  await persistQueryClientSave(options(qc, persister));
  await settle();
  assert.deepEqual([...storage.disk.keys()].sort(), ['cache:index', 'cache:query:["saved-meals"]']);
});

test('days that are too old are dropped, but other lists stay', async () => {
  const storage = phone();
  const qc = client();
  const old = { updatedAt: Date.now() - 8 * DAY };
  qc.setQueryData(['daily-log', 'old'], { meals: [] }, old);
  qc.setQueryData(['presets'], ['Push'], old);
  await persistQueryClientSave(options(qc, persisterFor(storage)));
  await settle();
  const next = client();
  await persistQueryClientRestore(options(next, persisterFor(storage)));
  assert.equal(next.getQueryData(['daily-log', 'old']), undefined);
  assert.deepEqual(next.getQueryData(['presets']), ['Push']);
  assert.equal(storage.disk.has('cache:query:["daily-log","old"]'), false);
});

test('signing out deletes every saved query, even with a save still waiting', async () => {
  const storage = phone([['sb-auth-token', 'keep'], ['cache:query:["forgotten"]', '{}'], [KEY, 'old']]);
  const persister = persisterFor(storage);
  const qc = client();
  qc.setQueryData(['saved-meals'], [{ id: 'a' }]);
  persistQueryClientSave(options(qc, persister));
  await settle();
  qc.setQueryData(['saved-meals'], [{ id: 'b' }]);
  persistQueryClientSave(options(qc, persister));
  await persister.removeClient();
  await settle();
  assert.deepEqual([...storage.disk.keys()], ['sb-auth-token']);
});

test('one damaged entry does not lose the others', async () => {
  const storage = phone();
  const qc = client();
  qc.setQueryData(['saved-meals'], [{ id: 'a' }]);
  qc.setQueryData(['presets'], ['Push']);
  await persistQueryClientSave(options(qc, persisterFor(storage)));
  await settle();
  storage.disk.set('cache:query:["presets"]', '{broken');
  const next = client();
  await persistQueryClientRestore(options(next, persisterFor(storage)));
  assert.deepEqual(next.getQueryData(['saved-meals']), [{ id: 'a' }]);
  assert.equal(next.getQueryData(['presets']), undefined);
});
