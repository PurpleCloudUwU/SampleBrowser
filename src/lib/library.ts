import { useSyncExternalStore } from 'react';
import type { LibraryItem, LibraryPayload } from '../../shared/types';
import { fetchLibrary } from './api';

export interface FolderNode {
  key: string;
  root: string;
  dir: string;
  name: string;
  parent: string | null;
  children: string[];
  files: string[];
  total: number;
}

export interface LibIndex {
  payload: LibraryPayload;
  items: LibraryItem[];
  byId: Map<string, LibraryItem>;
  hay: Map<string, string>;
  folders: Map<string, FolderNode>;
  categories: { name: string; count: number }[];
  dupGroups: string[][];
  /** auto tags from file names, most common first */
  autoTags: string[];
}

/** All file ids in a folder and its subfolders. */
export function folderFileIds(index: LibIndex, key: string): string[] {
  const out: string[] = [];
  const walk = (k: string) => {
    const n = index.folders.get(k);
    if (!n) return;
    for (const id of n.files) out.push(id);
    n.children.forEach(walk);
  };
  walk(key);
  return out;
}

/** "Samples › Pack › Kicks" style path for a folder key. */
export function folderPathLabel(index: LibIndex, key: string): string {
  const parts: string[] = [];
  for (let k: string | null = key; k; k = index.folders.get(k)?.parent ?? null) {
    const n = index.folders.get(k);
    if (!n) break;
    parts.unshift(n.name);
  }
  return parts.join(' › ');
}

export const CATEGORY_ORDER = [
  'Kicks', 'Snares', 'Claps', 'Hats', 'Cymbals', 'Percussion', '808s', 'Drum Loops', 'Bass', 'Leads',
  'Plucks', 'Keys', 'Pads', 'Synths', 'Guitar', 'Vocals', 'FX', 'Loops', 'MIDI',
];

export const folderKey = (root: string, dir: string) => `${root}:${dir}`;

interface LibState {
  status: 'loading' | 'ready' | 'error';
  index: LibIndex | null;
  error: string | null;
  rescanning: boolean;
}

let state: LibState = { status: 'loading', index: null, error: null, rescanning: false };
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const set = (patch: Partial<LibState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export const useLibrary = () => useSyncExternalStore(subscribe, () => state);
export const getLibraryIndex = () => state.index;

export async function loadLibrary(rescan = false): Promise<void> {
  set(rescan ? { rescanning: true } : { status: state.index ? 'ready' : 'loading' });
  try {
    const payload = await fetchLibrary(rescan);
    set({ status: 'ready', index: buildIndex(payload), error: null, rescanning: false });
  } catch (e) {
    set({ status: state.index ? 'ready' : 'error', error: String(e), rescanning: false });
  }
}

/**
 * The server watches the library folders. When files appear or disappear (a Splice download,
 * a sample saved from Live …) it says so and the list refreshes on its own.
 */
const events = new EventSource('/api/events'); // reconnects by itself, e.g. after a dev-server restart
events.addEventListener('library-changed', async (e) => {
  const summary = JSON.parse((e as MessageEvent<string>).data) as { added: number; removed: number; roots: string[] };
  await loadLibrary();
  const labels = summary.roots.map((r) => state.index?.payload.roots.find((x) => x.id === r)?.label ?? r).join(', ');
  const { toast } = await import('../state/store');
  if (summary.added) toast(`${summary.added} new in ${labels}`);
  else if (summary.removed) toast(`${summary.removed} removed from ${labels}`);
});
import.meta.hot?.dispose(() => events.close()); // development: no second connection after a hot reload

/** Remove deleted files from the in-memory index. */
export function removeFromLibrary(ids: string[]): void {
  if (!state.index) return;
  const gone = new Set(ids);
  const payload = state.index.payload;
  set({ index: buildIndex({ ...payload, items: payload.items.filter((it) => !gone.has(it.id)) }) });
}

function buildIndex(payload: LibraryPayload): LibIndex {
  const byId = new Map<string, LibraryItem>();
  const hay = new Map<string, string>();
  const folders = new Map<string, FolderNode>();
  const rootLabel = new Map(payload.roots.map((r) => [r.id, r.label]));

  const ensure = (root: string, dir: string): FolderNode => {
    const key = folderKey(root, dir);
    let n = folders.get(key);
    if (n) return n;
    const parentDir = dir === '' ? null : dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '';
    n = {
      key,
      root,
      dir,
      name: dir ? dir.slice(dir.lastIndexOf('/') + 1) : rootLabel.get(root) ?? root,
      parent: parentDir === null ? null : folderKey(root, parentDir),
      children: [],
      files: [],
      total: 0,
    };
    folders.set(key, n);
    if (parentDir !== null) ensure(root, parentDir).children.push(key);
    return n;
  };

  for (const r of payload.roots) if (r.exists) ensure(r.id, '');

  const catCount = new Map<string, number>();
  const tagCount = new Map<string, number>();
  const dupMap = new Map<string, string[]>();

  for (const it of payload.items) {
    byId.set(it.id, it);
    hay.set(it.id, `${it.name} ${it.dir} ${it.tags.join(' ')} ${it.category ?? ''} ${it.format} ${it.key ?? ''}`.toLowerCase());
    const node = ensure(it.root, it.dir);
    node.files.push(it.id);
    for (let k: string | null = node.key; k; k = folders.get(k)!.parent) folders.get(k)!.total++;
    if (it.category) catCount.set(it.category, (catCount.get(it.category) ?? 0) + 1);
    for (const t of it.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
    if (it.type === 'audio') {
      const dk = `${it.name.toLowerCase()}|${it.size}`;
      const g = dupMap.get(dk);
      if (g) g.push(it.id);
      else dupMap.set(dk, [it.id]);
    }
  }

  for (const n of folders.values()) {
    n.children.sort((a, b) => folders.get(a)!.name.localeCompare(folders.get(b)!.name, undefined, { numeric: true }));
  }

  const categories = CATEGORY_ORDER.filter((c) => catCount.has(c)).map((name) => ({ name, count: catCount.get(name)! }));

  return {
    payload,
    items: payload.items,
    byId,
    hay,
    folders,
    categories,
    dupGroups: [...dupMap.values()].filter((g) => g.length > 1),
    autoTags: [...tagCount.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t),
  };
}
