import { useSyncExternalStore } from 'react';
import type { PluginInfo, PluginKind, PluginsPayload } from '../../shared/plugins';
import { liveDevice } from '../../shared/liveDevices';
import { apiFetch } from './api';
import { desktop } from './desktop';
import { isLiveConnected } from './live';
import { setImage } from './images';
import { toast } from '../state/store';

interface PluginState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  payload: PluginsPayload | null;
  byId: Map<string, PluginInfo>;
}

let state: PluginState = { status: 'idle', payload: null, byId: new Map() };
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const set = (patch: Partial<PluginState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export const usePlugins = () => useSyncExternalStore(subscribe, () => state);
export const getPlugin = (id: string) => state.byId.get(id);

/** Plug-ins from Live's own database. Cheap: the server re-reads it only when Live changed it. */
export async function loadPlugins(rescan = false): Promise<void> {
  if (state.status === 'loading') return;
  set({ status: state.payload ? 'ready' : 'loading' });
  try {
    const res = await fetch('/api/plugins' + (rescan ? '?rescan=1' : ''));
    const payload = (await res.json()) as PluginsPayload;
    set({ status: 'ready', payload, byId: new Map(payload.plugins.map((p) => [p.id, p])) });
    if (rescan) toast(`${payload.plugins.length} plug-ins from Live`);
  } catch (e) {
    set({ status: 'error' });
    toast(`Could not read the plug-in list: ${e}`);
  }
}

/**
 * Add devices that Live's browser lists but our built-in list doesn't know (Max for Live devices,
 * devices from Packs, renamed devices in newer Live versions). Called once Live is connected.
 */
export async function syncLiveDevices(): Promise<void> {
  const call = desktop?.live?.call;
  if (!call || !state.payload) return;
  try {
    const found = (await call('list_devices', {})) as { name: string; kind: PluginKind }[];
    const known = new Set(state.payload.plugins.filter((p) => p.format === 'Live').map((p) => `${p.kind}:${p.name.toLowerCase()}`));
    const extra = found.filter((d) => !known.has(`${d.kind}:${d.name.toLowerCase()}`)).map((d) => liveDevice(d.name, d.kind, ['from Live']));
    if (!extra.length) return;
    const plugins = [...state.payload.plugins, ...extra].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    set({ payload: { ...state.payload, plugins }, byId: new Map(plugins.map((p) => [p.id, p])) });
  } catch {
    /* older bridge without list_devices: keep the built-in list */
  }
}

/** Screenshot of the plug-in's window: a large copy for the description and a small one for the list. */
export async function setPluginScreenshot(id: string, image: Blob | null): Promise<void> {
  await setImage(`plugin-shot:${id}`, image, 1600);
  await setImage(`plugin:${id}`, image, 160);
  const p = state.byId.get(id);
  toast(image ? `Screenshot saved for ${p?.name ?? 'plugin'}` : 'Screenshot removed');
}

/** First image in a paste or drop, if any. */
export function imageFrom(dt: DataTransfer | null): File | null {
  if (!dt) return null;
  for (const f of Array.from(dt.files)) if (f.type.startsWith('image/')) return f;
  for (const item of Array.from(dt.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) return item.getAsFile();
  }
  return null;
}

/** "Paste screenshot" from the menu: read the clipboard directly (Ctrl+V works too). */
export async function pasteScreenshotFromClipboard(id: string): Promise<void> {
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => t.startsWith('image/'));
      if (type) return setPluginScreenshot(id, await item.getType(type));
    }
    toast('No image in the clipboard – take one with Win+Shift+S first');
  } catch {
    toast('Select the plugin and press Ctrl+V to paste the screenshot');
  }
}

export async function revealPlugin(id: string): Promise<void> {
  await apiFetch(`/api/reveal-plugin?id=${encodeURIComponent(id)}`, { method: 'POST' });
}

/** Instruments go onto a new MIDI track, effects onto the selected track. */
export async function loadPluginIntoLive(p: PluginInfo): Promise<void> {
  const api = desktop?.live;
  if (!api?.call) return toast('Loading into Live works in the desktop app');
  if (!isLiveConnected()) return toast('Live is not connected – select “SampleBrowser” as Control Surface in Live’s preferences');
  try {
    const r = (await api.call('load_plugin', { name: p.name, vendor: p.vendor, format: p.format, kind: p.kind })) as { track: string; new_track: boolean };
    toast(r.new_track ? `${p.name} on new track “${r.track}”` : `${p.name} added to “${r.track}”`);
  } catch (e) {
    toast(`Could not load ${p.name}: ${e instanceof Error ? e.message : e}`);
  }
}
