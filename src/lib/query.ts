import { useCallback, useMemo } from 'react';
import type { LibraryItem } from '../../shared/types';
import type { FolderNode, LibIndex } from './library';
import { folderKey } from './library';
import { useStore, type Filters, type View } from '../state/store';
import { compatible, keySortValue, parseKeyLabel } from './keys';
import { durationOf, kindOf } from './player';

export type Row = { t: 'folder'; node: FolderNode } | { t: 'item'; item: LibraryItem };

export interface RowsResult {
  rows: Row[];
  items: LibraryItem[];
  tagCounts: [string, number][];
}

/** Ids in the order shown, for shift-select and arrow keys. Updated on every compute. */
export let currentOrder: string[] = [];

/* ---------- folder tags ---------- */

let inheritMemo: { index: LibIndex; folderTags: Record<string, string[]>; cache: Map<string, string[]> } | null = null;

/** Tags a folder passes down to everything inside it: its own plus all parent folders'. */
export function inheritedFolderTags(index: LibIndex, folderTags: Record<string, string[]>, key: string): string[] {
  if (!inheritMemo || inheritMemo.index !== index || inheritMemo.folderTags !== folderTags) {
    inheritMemo = { index, folderTags, cache: new Map() };
  }
  const cache = inheritMemo.cache;
  const resolve = (k: string): string[] => {
    const hit = cache.get(k);
    if (hit) return hit;
    const parent = index.folders.get(k)?.parent;
    const own = folderTags[k] ?? [];
    const up = parent ? resolve(parent) : [];
    const out = !up.length ? own : !own.length ? up : [...new Set([...up, ...own])];
    cache.set(k, out);
    return out;
  };
  return resolve(key);
}

/** Each inherited tag with the folder it comes from, nearest folder first. */
export function folderTagSources(index: LibIndex, folderTags: Record<string, string[]>, key: string) {
  const out: { tag: string; from: string; key: string }[] = [];
  const seen = new Set<string>();
  for (let k: string | null = key; k; k = index.folders.get(k)?.parent ?? null) {
    for (const tag of folderTags[k] ?? []) {
      if (seen.has(tag)) continue;
      seen.add(tag);
      out.push({ tag, from: index.folders.get(k)?.name ?? k, key: k });
    }
  }
  return out;
}

export function effectiveTags(it: LibraryItem, userTags: Record<string, string[]>, inherited: string[]): string[] {
  const u = userTags[it.id];
  if (!u?.length && !inherited.length) return it.tags;
  return [...new Set([...it.tags, ...(u ?? []), ...inherited])];
}

/** item → all its tags (file name, own, folder). */
export function useTagResolver(index: LibIndex) {
  const userTags = useStore((s) => s.userTags);
  const folderTags = useStore((s) => s.folderTags);
  return useCallback(
    (it: LibraryItem) => effectiveTags(it, userTags, inheritedFolderTags(index, folderTags, folderKey(it.root, it.dir))),
    [index, userTags, folderTags],
  );
}

/** Every tag the user might want to pick from. */
export function knownTags(index: LibIndex, userTags: Record<string, string[]>, folderTags: Record<string, string[]>): string[] {
  const own = new Set<string>();
  for (const list of Object.values(folderTags)) list.forEach((t) => own.add(t));
  for (const list of Object.values(userTags)) list.forEach((t) => own.add(t));
  return [...own, ...index.autoTags.filter((t) => !own.has(t))];
}

/* ---------- rows ---------- */

export function activeFilterCount(f: Filters): number {
  return (
    (f.bpmMin != null || f.bpmMax != null ? 1 : 0) +
    (f.keys.length || f.matchProject ? 1 : 0) +
    (f.kind !== 'all' ? 1 : 0) +
    (f.types.length ? 1 : 0) +
    (f.tags.length ? 1 : 0)
  );
}

function collect(index: LibIndex, node: FolderNode, out: LibraryItem[]) {
  for (const id of node.files) out.push(index.byId.get(id)!);
  for (const k of node.children) collect(index, index.folders.get(k)!, out);
}

function baseItems(index: LibIndex, view: View, s: { crates: { id: string; items: string[] }[]; favorites: string[]; recent: string[] }, browse: boolean, hasQuery: boolean) {
  const pick = (ids: string[]) => ids.map((id) => index.byId.get(id)).filter((x): x is LibraryItem => !!x);
  let folders: FolderNode[] = [];
  let items: LibraryItem[];
  switch (view.kind) {
    case 'all':
      items = index.items;
      break;
    case 'favorites':
      items = pick(s.favorites);
      break;
    case 'recent':
      items = pick(s.recent);
      break;
    case 'duplicates':
      items = pick(index.dupGroups.flat());
      break;
    case 'category':
      items = index.items.filter((i) => i.category === view.name);
      break;
    case 'crate':
      items = pick(s.crates.find((c) => c.id === view.id)?.items ?? []);
      break;
    case 'plugins':
    case 'splice':
      items = []; // shown by the plugin browser / Splice panel
      break;
    case 'folder': {
      const node = index.folders.get(folderKey(view.root, view.dir));
      items = [];
      if (node) {
        if (browse && !hasQuery) {
          folders = node.children.map((k) => index.folders.get(k)!);
          items = pick(node.files);
        } else collect(index, node, items);
      }
      break;
    }
  }
  return { items, folders };
}

export function useRows(index: LibIndex): RowsResult {
  const view = useStore((s) => s.view);
  const query = useStore((s) => s.query);
  const filters = useStore((s) => s.filters);
  const sort = useStore((s) => s.sort);
  const crates = useStore((s) => s.crates);
  const favorites = useStore((s) => s.favorites);
  const recent = useStore((s) => s.recent);
  const userTags = useStore((s) => s.userTags);
  const folderTags = useStore((s) => s.folderTags);
  const browse = useStore((s) => s.browseFolders);
  const projectKey = useStore((s) => s.settings.projectKey);

  return useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    const { items: base, folders } = baseItems(index, view, { crates, favorites, recent }, browse, tokens.length > 0);
    const tagsOf = (it: LibraryItem) => effectiveTags(it, userTags, inheritedFolderTags(index, folderTags, folderKey(it.root, it.dir)));

    const keySet = filters.keys.map(parseKeyLabel).filter((k): k is NonNullable<typeof k> => !!k);
    const proj = filters.matchProject ? parseKeyLabel(projectKey) : null;

    const passNoTags = (it: LibraryItem) => {
      if (tokens.length) {
        const h = index.hay.get(it.id)!;
        let extra: string | null = null;
        for (const t of tokens) {
          if (h.includes(t)) continue;
          extra ??= tagsOf(it).join(' ');
          if (!extra.includes(t)) return false;
        }
      }
      if (filters.bpmMin != null && (it.bpm == null || it.bpm < filters.bpmMin)) return false;
      if (filters.bpmMax != null && (it.bpm == null || it.bpm > filters.bpmMax)) return false;
      if (keySet.length || proj) {
        const k = parseKeyLabel(it.key);
        if (!k) return false;
        if (keySet.length && !keySet.some((x) => x.pc === k.pc && x.minor === k.minor)) return false;
        if (proj && !compatible(k, proj)) return false;
      }
      if (filters.kind !== 'all' && kindOf(it) !== filters.kind) return false;
      if (filters.types.length && !filters.types.includes(it.type)) return false;
      return true;
    };

    const stage1 = base.filter(passNoTags);
    const counts = new Map<string, number>();
    for (const it of stage1) for (const t of tagsOf(it)) counts.set(t, (counts.get(t) ?? 0) + 1);
    const items = filters.tags.length
      ? stage1.filter((it) => {
          const tg = tagsOf(it);
          return filters.tags.every((t) => tg.includes(t));
        })
      : stage1;

    const keepOrder = view.kind === 'recent' || view.kind === 'duplicates';
    if (!keepOrder) {
      const d = sort.dir;
      const val = (it: LibraryItem): number | string | null => {
        switch (sort.col) {
          case 'name': return it.name.toLowerCase();
          case 'bpm': return it.bpm;
          case 'key': return it.key ? keySortValue(parseKeyLabel(it.key)) : null;
          case 'length': return durationOf(it);
          case 'added': return -it.mtime;
        }
      };
      const decorated = items.map((it) => ({ it, v: val(it) }));
      decorated.sort((a, b) => {
        if (a.v === b.v) return a.it.name < b.it.name ? -1 : 1;
        if (a.v == null) return 1;
        if (b.v == null) return -1;
        return (a.v < b.v ? -1 : 1) * d;
      });
      items.splice(0, items.length, ...decorated.map((x) => x.it));
    }

    const visibleFolders = folders.filter((f) => f.total > 0);
    const rows: Row[] = [...visibleFolders.map((node) => ({ t: 'folder' as const, node })), ...items.map((item) => ({ t: 'item' as const, item }))];
    currentOrder = items.map((i) => i.id);
    const tagCounts = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
    return { rows, items, tagCounts };
  }, [index, view, query, filters, sort, crates, favorites, recent, userTags, folderTags, browse, projectKey]);
}
