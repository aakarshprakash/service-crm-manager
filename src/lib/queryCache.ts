import { File, Paths } from 'expo-file-system';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';
import type { PersistedClient } from '@tanstack/react-query-persist-client';

/**
 * Keeps the last API answers on the phone so every screen opens instantly with what
 * the manager saw last time, then refreshes in the background. The API server is
 * far away (each request ~0.3 s or more on mobile data), so this hides most waiting.
 */
const file = (key: string) => new File(Paths.document, `query-cache-${key.replace(/[^a-z0-9-]/gi, '_')}.json`);

const fileStorage = {
  getItem: async (key: string) => {
    try {
      const f = file(key);
      return f.exists ? f.textSync() : null;
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string) => {
    try {
      file(key).write(value);
    } catch {
      /* disk full: the in-memory cache still works */
    }
  },
  removeItem: async (key: string) => {
    try {
      const f = file(key);
      if (f.exists) f.delete();
    } catch {
      /* ignore */
    }
  },
};

/** Most screens a manager opens in a day; older answers are dropped from the file (they stay in memory). */
const MAX_SAVED = 150;

/**
 * What goes in the file: lists keep only their first page (scrolling loads the rest again), and only the most
 * recently used answers are kept, so the file stays small and the app starts fast however long it is used.
 */
function serialize(client: PersistedClient): string {
  const queries = client.clientState.queries
    .slice()
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    .slice(0, MAX_SAVED)
    .map((q) => {
      const data = q.state.data as { pages?: unknown[]; pageParams?: unknown[] } | undefined;
      if (!data?.pages || data.pages.length <= 1) return q;
      return { ...q, state: { ...q.state, data: { pages: data.pages.slice(0, 1), pageParams: (data.pageParams ?? []).slice(0, 1) } } };
    });
  return JSON.stringify({ ...client, clientState: { ...client.clientState, queries } });
}

export const queryPersister = createAsyncStoragePersister({ storage: fileStorage, key: 'servon', throttleTime: 2000, serialize });

/** One day: older than that, a screen shows a spinner and loads fresh. */
export const PERSIST_MAX_AGE = 24 * 60 * 60_000;

/** Search results and pickers aren't worth keeping. */
const SKIP = new Set(['customer-search', 'line-items', 'stock-items']);

/** A list filtered by something typed: a search, not a screen to reopen. */
const typed = (key: readonly unknown[]) => key.some((k) => (typeof k === 'object' && k !== null && !!(k as { search?: unknown }).search) || k === 'unpaid-picker');

export function shouldPersistQuery(query: Query): boolean {
  return query.state.status === 'success' && !SKIP.has(String(query.queryKey[0])) && !typed(query.queryKey);
}
