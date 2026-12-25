import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client';

/** The parts of AsyncStorage that are used here. */
type Storage = {
  getAllKeys: () => Promise<readonly string[]>;
  multiGet: (keys: string[]) => Promise<readonly (readonly [string, string | null])[]>;
  multiSet: (pairs: [string, string][]) => Promise<unknown>;
  multiRemove: (keys: string[]) => Promise<unknown>;
};

type SavedQuery = PersistedClient['clientState']['queries'][number];
type Index = { buster: string; timestamp: number; hashes: string[] };

/** These only describe a download in progress, so they are not worth a write. */
const DOWNLOAD_STATE = new Set(['fetchStatus', 'fetchMeta', 'fetchFailureCount', 'fetchFailureReason']);

function sameState(a: SavedQuery['state'] | undefined, b: SavedQuery['state']) {
  if (!a) return false;
  for (const key of Object.keys(b) as (keyof typeof b)[]) {
    if (!DOWNLOAD_STATE.has(key) && a[key] !== b[key]) return false;
  }
  return true;
}

/**
 * Saves each query under its own key and writes only the ones that changed. Saving everything as
 * one text means that adding one food also rewrites every saved meal, workout and exercise.
 *
 * Queries downloaded longer ago than `maxAge` allows are left out when loading. Otherwise every day
 * the app was ever opened stays saved, and each launch gets slower than the one before.
 */
export function createSplitPersister({ storage, key, maxAge, throttleTime = 1000 }: {
  storage: Storage;
  /** Also the key where versions up to 1.2 saved everything as one text. */
  key: string;
  /** How long a query may stay saved after its last download, in milliseconds. */
  maxAge: (queryKey: readonly unknown[]) => number;
  throttleTime?: number;
}): Persister {
  const indexKey = `${key}:index`;
  const queryKey = (hash: string) => `${key}:query:${hash}`;

  /** What is on the phone now, by query hash. */
  let onDisk = new Map<string, SavedQuery['state']>();
  let legacy = false;
  let latest: PersistedClient | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Reads, writes and removals run one after another.
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue<T>(job: () => Promise<T>): Promise<T> {
    const result = queue.then(job);
    queue = result.catch(() => {});
    return result;
  }

  async function save() {
    const client = latest;
    latest = null;
    if (!client) return;
    const { queries } = client.clientState;
    const next = new Map<string, SavedQuery['state']>();
    const pairs: [string, string][] = [];
    for (const query of queries) {
      next.set(query.queryHash, query.state);
      if (!sameState(onDisk.get(query.queryHash), query.state)) {
        pairs.push([queryKey(query.queryHash), JSON.stringify(query)]);
      }
    }
    const removed: string[] = [];
    for (const hash of onDisk.keys()) {
      if (!next.has(hash)) removed.push(queryKey(hash));
    }
    if (pairs.length === 0 && removed.length === 0) return;
    const index: Index = { buster: client.buster, timestamp: client.timestamp, hashes: [...next.keys()] };
    // One call, so the index never names a query that was not saved.
    await storage.multiSet([...pairs, [indexKey, JSON.stringify(index)]]);
    onDisk = next;
    if (legacy) {
      removed.push(key);
      legacy = false;
    }
    if (removed.length > 0) await storage.multiRemove(removed);
  }

  function fresh(query: SavedQuery) {
    return Date.now() - query.state.dataUpdatedAt <= maxAge(query.queryKey);
  }

  async function restore(): Promise<PersistedClient | undefined> {
    const [[, indexText], [, legacyText]] = await storage.multiGet([indexKey, key]);
    if (!indexText) {
      if (!legacyText) return undefined;
      legacy = true;
      const client = JSON.parse(legacyText) as PersistedClient;
      client.clientState.queries = client.clientState.queries.filter(fresh);
      return client;
    }
    const index = JSON.parse(indexText) as Index;
    const queries: SavedQuery[] = [];
    const unusable: string[] = [];
    for (const [name, text] of index.hashes.length > 0 ? await storage.multiGet(index.hashes.map(queryKey)) : []) {
      try {
        const query = JSON.parse(text ?? '') as SavedQuery;
        if (fresh(query)) {
          queries.push(query);
          onDisk.set(query.queryHash, query.state);
          continue;
        }
      } catch {
        // One damaged entry only means that query is downloaded again.
      }
      unusable.push(name);
    }
    if (unusable.length > 0) await storage.multiRemove(unusable);
    return { buster: index.buster, timestamp: index.timestamp, clientState: { mutations: [], queries } };
  }

  return {
    persistClient(client) {
      latest = client;
      timer ??= setTimeout(() => {
        timer = null;
        void enqueue(save).catch(() => {});
      }, throttleTime);
    },
    restoreClient: () => enqueue(restore),
    /** Deletes everything saved here, whatever the index says. */
    removeClient() {
      latest = null;
      return enqueue(async () => {
        onDisk = new Map();
        legacy = false;
        const names: string[] = [];
        for (const name of await storage.getAllKeys()) {
          if (name === key || name.startsWith(`${key}:`)) names.push(name);
        }
        if (names.length > 0) await storage.multiRemove(names);
      });
    },
  };
}
