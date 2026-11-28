import { useSyncExternalStore } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { FileType } from '../../shared/types';
import { uid } from '../lib/format';

export type View =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'recent' }
  | { kind: 'duplicates' }
  | { kind: 'folder'; root: string; dir: string }
  | { kind: 'category'; name: string }
  | { kind: 'crate'; id: string }
  | { kind: 'plugins'; filter: PluginFilter }
  | { kind: 'splice' };

export type PluginFilter = 'all' | 'instrument' | 'effect' | 'favorites';
export const isPluginView = (v: View): v is { kind: 'plugins'; filter: PluginFilter } => v.kind === 'plugins';

export type SortCol = 'name' | 'bpm' | 'key' | 'length' | 'added';

export interface Filters {
  bpmMin: number | null;
  bpmMax: number | null;
  keys: string[];
  matchProject: boolean;
  kind: 'all' | 'oneshot' | 'loop';
  types: FileType[];
  tags: string[];
}

export interface Crate {
  id: string;
  name: string;
  color: string;
  items: string[];
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  filters: Filters;
  view: View;
}

export interface Settings {
  accent: string;
  waveColor: string | null;
  tint: string | null;
  tintAmount: number;
  bgOpacity: number;
  bgBlur: number;
  bgBrightness: number;
  bgSaturation: number;
  bgZoom: number;
  bgPosX: number;
  bgPosY: number;
  panelAlpha: number;
  panelBlur: number;
  palette: string[];
  density: 'compact' | 'normal';
  rowWaveforms: boolean;
  columns: { type: boolean; tags: boolean; bpm: boolean; key: boolean; length: boolean };
  normalize: boolean;
  loopLoops: boolean;
  autoplayArrows: boolean;
  volume: number;
  projectBpm: number;
  projectKey: string | null;
  syncTempo: boolean;
  alwaysOnTop: boolean;
  confirmDelete: boolean;
  pauseOnBlur: boolean;
  /** send the preview audio through a VST3 plugin (desktop app) */
  vstSend: boolean;
  vstPath: string;
}

export interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  /** show "don't ask again" */
  allowSkip?: boolean;
  resolve: (r: { ok: boolean; dontAsk: boolean }) => void;
}

export const LOOK_KEYS = [
  'accent', 'waveColor', 'tint', 'tintAmount', 'bgOpacity', 'bgBlur', 'bgBrightness', 'bgSaturation', 'bgZoom',
  'bgPosX', 'bgPosY', 'panelAlpha', 'panelBlur', 'palette',
] as const;
export type Look = Pick<Settings, (typeof LOOK_KEYS)[number]>;

export interface ThemePreset {
  id: string;
  name: string;
  look: Look;
  /** saved themes keep their own background image in IndexedDB under "theme:<id>" */
  hasImage: boolean;
  builtin?: boolean;
}

export type SectionId = 'library' | 'folders' | 'splice' | 'sounds' | 'plugins' | 'crates' | 'searches';

export interface SidebarLayout {
  order: SectionId[];
  collapsed: SectionId[];
  tileOrder: Partial<Record<SectionId, string[]>>;
  /** "<section>:<tile id>" */
  hidden: string[];
}

export interface PinnedFolder {
  key: string;
  label?: string;
}

export interface MenuItem {
  label?: string;
  icon?: LucideIcon;
  hint?: string;
  onClick?: () => void;
  disabled?: boolean;
  header?: boolean;
  separator?: boolean;
  checked?: boolean;
  danger?: boolean;
  color?: string;
  submenu?: MenuItem[];
}

export interface TagDialogState {
  title: string;
  tags: string[];
  inherited: { tag: string; from: string }[];
  suggestions: string[];
  resolve: (tags: string[] | null) => void;
}

interface Persisted {
  crates: Crate[];
  searches: SavedSearch[];
  favorites: string[];
  recent: string[];
  userTags: Record<string, string[]>;
  folderTags: Record<string, string[]>;
  pinnedFolders: PinnedFolder[];
  sidebar: SidebarLayout;
  themes: ThemePreset[];
  settings: Settings;
  pluginFavorites: string[];
}

interface Session {
  view: View;
  history: View[];
  histIndex: number;
  query: string;
  filters: Filters;
  sort: { col: SortCol; dir: 1 | -1 };
  selected: string[];
  focused: string | null;
  anchor: string | null;
  browseFolders: boolean;
  settingsOpen: boolean;
  settingsTab: 'look' | 'playback' | 'library';
  detailOpen: boolean;
  transpose: number;
  loopOverride: boolean | null;
  toast: { text: string; id: number } | null;
  menu: { x: number; y: number; items: MenuItem[] } | null;
  modal: { title: string; value: string; placeholder?: string; resolve: (v: string | null) => void } | null;
  tagDialog: TagDialogState | null;
  confirm: ConfirmState | null;
  /** where playback was paused, so play continues from there */
  paused: { id: string; pos: number } | null;
  pluginFocused: string | null;
}

export type State = Persisted & Session;

export const CRATE_COLORS = ['#e9508f', '#ff7a59', '#f2b84b', '#76d38f', '#3fc1c9', '#5b8def', '#9b6bff', '#c86bfa', '#8b8798'];
export const ACCENTS = ['#b18cff', '#ff6fb5', '#ff7a59', '#f2c14b', '#5ee3a1', '#3fc1e0', '#6f8bff', '#e8e6f0'];

export const EMPTY_FILTERS: Filters = { bpmMin: null, bpmMax: null, keys: [], matchProject: false, kind: 'all', types: [], tags: [] };

export const DEFAULT_LOOK: Look = {
  accent: ACCENTS[0],
  waveColor: null,
  tint: null,
  tintAmount: 0.12,
  bgOpacity: 0.45,
  bgBlur: 0,
  bgBrightness: 1,
  bgSaturation: 1,
  bgZoom: 1,
  bgPosX: 50,
  bgPosY: 50,
  panelAlpha: 0.78,
  panelBlur: 18,
  palette: [],
};

export const DEFAULT_SETTINGS: Settings = {
  ...DEFAULT_LOOK,
  density: 'compact',
  rowWaveforms: true,
  columns: { type: true, tags: true, bpm: true, key: true, length: true },
  normalize: true,
  loopLoops: true,
  autoplayArrows: false,
  volume: 0.8,
  projectBpm: 120,
  projectKey: null,
  syncTempo: false,
  alwaysOnTop: false,
  confirmDelete: true,
  pauseOnBlur: true,
  vstSend: true,
  vstPath: 'C:\\Program Files\\Common Files\\VST3\\MiniMeters\\MiniMeters - Audio-Server.vst3',
};

export const DEFAULT_SIDEBAR: SidebarLayout = {
  order: ['library', 'folders', 'splice', 'sounds', 'plugins', 'crates', 'searches'],
  collapsed: [],
  tileOrder: {},
  hidden: [],
};

const STORAGE_KEY = 'sample-browser:v1';

const PERSISTED_KEYS = ['crates', 'searches', 'favorites', 'recent', 'userTags', 'folderTags', 'pinnedFolders', 'sidebar', 'themes', 'settings', 'pluginFavorites'] as const;

function mergePersisted(p: Partial<Persisted>): Persisted {
  const base: Persisted = {
    crates: [], searches: [], favorites: [], recent: [], userTags: {}, folderTags: {}, pinnedFolders: [],
    sidebar: DEFAULT_SIDEBAR, themes: [], settings: DEFAULT_SETTINGS, pluginFavorites: [],
  };
  // New sections go where the default order puts them, not at the end.
  const saved = p.sidebar?.order ?? [];
  for (const [i, s] of DEFAULT_SIDEBAR.order.entries()) {
    if (!saved.includes(s)) saved.splice(Math.min(i, saved.length), 0, s);
  }
  if (p.sidebar) p.sidebar.order = saved;
  const order = [...(p.sidebar?.order ?? []), ...DEFAULT_SIDEBAR.order].filter((s, i, a) => a.indexOf(s) === i);
  return {
    ...base,
    ...p,
    sidebar: { ...DEFAULT_SIDEBAR, ...p.sidebar, order },
    settings: { ...DEFAULT_SETTINGS, ...p.settings, columns: { ...DEFAULT_SETTINGS.columns, ...p.settings?.columns } },
  };
}

/** Local copy for an instant first paint; the file on disk (via the server) wins once loaded. */
function loadPersisted(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return mergePersisted(raw ? (JSON.parse(raw) as Partial<Persisted>) : {});
  } catch {
    return mergePersisted({});
  }
}

const hadLocalData = (() => {
  try {
    return !!localStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
})();

let state: State = {
  ...loadPersisted(),
  view: { kind: 'all' },
  history: [{ kind: 'all' }],
  histIndex: 0,
  query: '',
  filters: EMPTY_FILTERS,
  sort: { col: 'name', dir: 1 },
  selected: [],
  focused: null,
  anchor: null,
  browseFolders: true,
  settingsOpen: false,
  settingsTab: 'look',
  detailOpen: true,
  transpose: 0,
  loopOverride: null,
  toast: null,
  menu: null,
  modal: null,
  tagDialog: null,
  confirm: null,
  paused: null,
  pluginFocused: null,
};

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

let persistTimer: number | undefined;
let hydrated = false;
let lastSaved = '';

const persistedJson = () => JSON.stringify(Object.fromEntries(PERSISTED_KEYS.map((k) => [k, state[k]])));

async function saveToServer(json: string) {
  if (json === lastSaved) return;
  const res = await fetch('/api/state', { method: 'PUT', body: json, headers: { 'X-Sample-Browser': '1' } });
  if (res.ok) lastSaved = json;
}

function schedulePersist() {
  clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    const json = persistedJson();
    try {
      localStorage.setItem(STORAGE_KEY, json);
    } catch {
      /* storage full or blocked: the server copy still works */
    }
    // Never overwrite the file before we have read it.
    if (hydrated) saveToServer(json).catch(() => {});
  }, 400);
}

/**
 * Load crates, tags, themes and settings from the data file. The first time, whatever this browser
 * had stored locally is uploaded instead, so nothing made in v0.1/v0.2 gets lost.
 */
export async function hydrateFromServer(): Promise<void> {
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (res.status === 200) {
      const text = await res.text();
      lastSaved = text;
      setState(mergePersisted(JSON.parse(text) as Partial<Persisted>));
    } else if (res.status === 204 && hadLocalData) {
      await saveToServer(persistedJson());
    }
  } catch {
    /* offline: keep the local copy */
  } finally {
    hydrated = true;
  }
}

/** The desktop window and the browser tab share the file: pick up changes made in the other one. */
export async function refreshFromServer(): Promise<void> {
  if (!hydrated) return;
  const res = await fetch('/api/state', { cache: 'no-store' }).catch(() => null);
  if (res?.status !== 200) return;
  const text = await res.text();
  if (text === lastSaved || text === persistedJson()) return;
  lastSaved = text;
  setState(mergePersisted(JSON.parse(text) as Partial<Persisted>));
}

export const getState = () => state;

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
  schedulePersist();
}

/** Select a slice of state. The selector must return an existing reference or a primitive. */
export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

export const normTag = (t: string) => t.trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-');

/* ---------- navigation ---------- */

const sameView = (a: View, b: View) => JSON.stringify(a) === JSON.stringify(b);

export function navigate(view: View) {
  setState((s) => {
    if (sameView(s.view, view)) return { query: '' };
    const history = [...s.history.slice(0, s.histIndex + 1), view].slice(-50);
    return { view, history, histIndex: history.length - 1, query: '', selected: [], anchor: null };
  });
}

export function goHistory(delta: -1 | 1) {
  setState((s) => {
    const i = s.histIndex + delta;
    if (i < 0 || i >= s.history.length) return {};
    return { histIndex: i, view: s.history[i], query: '', selected: [], anchor: null };
  });
}

/* ---------- selection ---------- */

export function selectItem(id: string, mods: { ctrl?: boolean; shift?: boolean }, order: string[]) {
  setState((s) => {
    if (mods.shift && s.anchor) {
      const a = order.indexOf(s.anchor);
      const b = order.indexOf(id);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        return { selected: order.slice(lo, hi + 1), focused: id };
      }
    }
    if (mods.ctrl) {
      const has = s.selected.includes(id);
      return { selected: has ? s.selected.filter((x) => x !== id) : [...s.selected, id], focused: id, anchor: id };
    }
    return { selected: [id], focused: id, anchor: id };
  });
}

/* ---------- favorites, recent, tags ---------- */

export function toggleFavorite(id: string) {
  setState((s) => ({
    favorites: s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [id, ...s.favorites],
  }));
}

export function setFavorite(ids: string[], on: boolean) {
  setState((s) => ({
    favorites: on ? [...ids.filter((id) => !s.favorites.includes(id)), ...s.favorites] : s.favorites.filter((x) => !ids.includes(x)),
  }));
}

export function togglePluginFavorite(id: string) {
  setState((s) => ({
    pluginFavorites: s.pluginFavorites.includes(id) ? s.pluginFavorites.filter((x) => x !== id) : [id, ...s.pluginFavorites],
  }));
}

export function pushRecent(id: string) {
  setState((s) => ({ recent: [id, ...s.recent.filter((x) => x !== id)].slice(0, 200) }));
}

export function addTag(id: string, tag: string) {
  const t = normTag(tag);
  if (!t) return;
  setState((s) => {
    const cur = s.userTags[id] ?? [];
    return cur.includes(t) ? {} : { userTags: { ...s.userTags, [id]: [...cur, t] } };
  });
}

export function setUserTags(id: string, tags: string[]) {
  setState((s) => ({ userTags: { ...s.userTags, [id]: tags.map(normTag).filter(Boolean) } }));
}

export function addTagsToItems(ids: string[], tags: string[]) {
  const clean = tags.map(normTag).filter(Boolean);
  setState((s) => {
    const next = { ...s.userTags };
    for (const id of ids) next[id] = [...new Set([...(next[id] ?? []), ...clean])];
    return { userTags: next };
  });
}

export function removeTag(id: string, tag: string) {
  setState((s) => ({ userTags: { ...s.userTags, [id]: (s.userTags[id] ?? []).filter((x) => x !== tag) } }));
}

export function setFolderTags(key: string, tags: string[]) {
  setState((s) => {
    const next = { ...s.folderTags };
    const clean = [...new Set(tags.map(normTag).filter(Boolean))];
    if (clean.length) next[key] = clean;
    else delete next[key];
    return { folderTags: next };
  });
}

/* ---------- crates & searches ---------- */

export function createCrate(name: string, items: string[] = []): Crate {
  const crate: Crate = { id: uid(), name, color: CRATE_COLORS[state.crates.length % CRATE_COLORS.length], items };
  setState((s) => ({ crates: [...s.crates, crate] }));
  if (items.length) toast(`Created ${name} with ${items.length} files`);
  return crate;
}

export function updateCrate(id: string, patch: Partial<Crate>) {
  setState((s) => ({ crates: s.crates.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
}

export function deleteCrate(id: string) {
  setState((s) => ({
    crates: s.crates.filter((c) => c.id !== id),
    ...(s.view.kind === 'crate' && s.view.id === id ? { view: { kind: 'all' } as View } : {}),
  }));
}

export function addToCrate(crateId: string, ids: string[]) {
  const crate = state.crates.find((c) => c.id === crateId);
  if (!crate) return;
  const have = new Set(crate.items);
  const fresh = ids.filter((id) => !have.has(id));
  updateCrate(crateId, { items: [...crate.items, ...fresh] });
  toast(fresh.length ? `Added ${fresh.length} to ${crate.name}` : `Already in ${crate.name}`);
}

export function removeFromCrate(crateId: string, ids: string[]) {
  const crate = state.crates.find((c) => c.id === crateId);
  if (!crate) return;
  const drop = new Set(ids);
  updateCrate(crateId, { items: crate.items.filter((x) => !drop.has(x)) });
  toast(`Removed ${ids.length} from ${crate.name}`);
}

export function saveSearch(name: string) {
  const { query, filters, view } = state;
  setState((s) => ({ searches: [...s.searches, { id: uid(), name, query, filters, view }] }));
  toast(`Saved search “${name}”`);
}

export function applySearch(s: SavedSearch) {
  navigate(s.view);
  setState({ query: s.query, filters: s.filters });
}

export function deleteSearch(id: string) {
  setState((s) => ({ searches: s.searches.filter((x) => x.id !== id) }));
}

export function renameSearch(id: string, name: string) {
  setState((s) => ({ searches: s.searches.map((x) => (x.id === id ? { ...x, name } : x)) }));
}

/* ---------- sidebar layout ---------- */

export function toggleSection(id: SectionId) {
  setState((s) => {
    const c = s.sidebar.collapsed;
    return { sidebar: { ...s.sidebar, collapsed: c.includes(id) ? c.filter((x) => x !== id) : [...c, id] } };
  });
}

/** Move `id` before `target` (or to the end when target is null). */
function moveInList<T>(list: T[], id: T, target: T | null, after: boolean): T[] {
  const rest = list.filter((x) => x !== id);
  if (target === null) return [...rest, id];
  let i = rest.indexOf(target);
  if (i < 0) return [...rest, id];
  if (after) i++;
  return [...rest.slice(0, i), id, ...rest.slice(i)];
}

export function moveSection(id: SectionId, target: SectionId, after: boolean) {
  setState((s) => ({ sidebar: { ...s.sidebar, order: moveInList(s.sidebar.order, id, target, after) } }));
}

/** `current` is the order shown right now, so tiles that were never moved keep their place. */
export function moveTile(section: SectionId, id: string, target: string, after: boolean, current: string[]) {
  setState((s) => ({
    sidebar: { ...s.sidebar, tileOrder: { ...s.sidebar.tileOrder, [section]: moveInList(current, id, target, after) } },
  }));
}

export function hideTile(section: SectionId, id: string) {
  setState((s) => ({ sidebar: { ...s.sidebar, hidden: [...s.sidebar.hidden, `${section}:${id}`] } }));
}

export function showHiddenTiles(section: SectionId) {
  setState((s) => ({ sidebar: { ...s.sidebar, hidden: s.sidebar.hidden.filter((h) => !h.startsWith(section + ':')) } }));
}

export function pinFolder(key: string) {
  setState((s) => (s.pinnedFolders.some((p) => p.key === key) ? {} : { pinnedFolders: [...s.pinnedFolders, { key }] }));
  toast('Pinned to sidebar');
}

export function unpinFolder(key: string) {
  setState((s) => ({ pinnedFolders: s.pinnedFolders.filter((p) => p.key !== key) }));
}

export function renamePinned(key: string, label: string) {
  setState((s) => ({ pinnedFolders: s.pinnedFolders.map((p) => (p.key === key ? { ...p, label } : p)) }));
}

/* ---------- settings & themes ---------- */

export function setFilters(patch: Partial<Filters>) {
  setState((s) => ({ filters: { ...s.filters, ...patch } }));
}

export function setSettings(patch: Partial<Settings>) {
  setState((s) => ({ settings: { ...s.settings, ...patch } }));
}

export function currentLook(): Look {
  const s = state.settings;
  return Object.fromEntries(LOOK_KEYS.map((k) => [k, s[k]])) as Look;
}

export function addTheme(t: ThemePreset) {
  setState((s) => ({ themes: [...s.themes, t] }));
}

export function updateTheme(id: string, patch: Partial<ThemePreset>) {
  setState((s) => ({ themes: s.themes.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
}

export function removeTheme(id: string) {
  setState((s) => ({ themes: s.themes.filter((t) => t.id !== id) }));
}

/* ---------- ui helpers ---------- */

let toastId = 0;
export function toast(text: string) {
  const id = ++toastId;
  setState({ toast: { text, id } });
  window.setTimeout(() => {
    if (state.toast?.id === id) setState({ toast: null });
  }, 2600);
}

export function openMenu(e: { clientX: number; clientY: number; preventDefault(): void; stopPropagation?(): void }, items: MenuItem[]) {
  e.preventDefault();
  e.stopPropagation?.();
  setState({ menu: { x: e.clientX, y: e.clientY, items } });
}

export function promptText(title: string, value = '', placeholder?: string): Promise<string | null> {
  return new Promise((resolve) => setState({ modal: { title, value, placeholder, resolve } }));
}

export function openTagDialog(opts: Omit<TagDialogState, 'resolve'>): Promise<string[] | null> {
  return new Promise((resolve) => setState({ tagDialog: { ...opts, resolve } }));
}

export function confirmDialog(opts: Omit<ConfirmState, 'resolve'>): Promise<{ ok: boolean; dontAsk: boolean }> {
  return new Promise((resolve) => setState({ confirm: { ...opts, resolve } }));
}

/** Forget files that no longer exist: crates, favorites, recent, tags, selection. */
export function purgeIds(ids: string[]) {
  const gone = new Set(ids);
  setState((s) => {
    const userTags = { ...s.userTags };
    for (const id of ids) delete userTags[id];
    return {
      crates: s.crates.map((c) => (c.items.some((x) => gone.has(x)) ? { ...c, items: c.items.filter((x) => !gone.has(x)) } : c)),
      favorites: s.favorites.filter((x) => !gone.has(x)),
      recent: s.recent.filter((x) => !gone.has(x)),
      userTags,
      selected: s.selected.filter((x) => !gone.has(x)),
      focused: s.focused && gone.has(s.focused) ? null : s.focused,
      anchor: s.anchor && gone.has(s.anchor) ? null : s.anchor,
    };
  });
}
