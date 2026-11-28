import { useEffect, useSyncExternalStore } from 'react';
import { desktop, type LiveState } from './desktop';
import { KEY_NAMES } from './keys';
import { getState, setSettings, toast } from '../state/store';

let live: LiveState = { connected: false };
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const useLive = () => useSyncExternalStore(subscribe, () => live);
export const isLiveConnected = () => live.connected;

const MINOR_LIKE = /minor|dorian|phrygian|aeolian|locrian/i;

/** Live's root note + scale name as our key label ("F#m", "Eb"), or null when the set has no scale. */
export function liveKey(s: LiveState): string | null {
  if (!s.connected || s.root_note == null || !s.scale_mode) return null;
  return KEY_NAMES[((s.root_note % 12) + 12) % 12] + (MINOR_LIKE.test(s.scale_name ?? '') ? 'm' : '');
}

function apply(s: LiveState) {
  live = s;
  listeners.forEach((l) => l());
  if (!s.connected) return;
  // Project tempo and key follow Live, so tempo sync and "fits project key" work without typing.
  const cur = getState().settings;
  const tempo = s.tempo != null ? Math.round(s.tempo * 100) / 100 : cur.projectBpm;
  const key = liveKey(s);
  if (tempo !== cur.projectBpm || key !== cur.projectKey) setSettings({ projectBpm: tempo, projectKey: key });
}

export function useLiveBridge() {
  useEffect(() => {
    const api = desktop?.live;
    if (!api) return;
    api.state().then(apply).catch(() => {});
    return api.onState(apply);
  }, []);
}

/** Each file onto its own new MIDI track with a Simpler. */
export async function loadIntoLive(ids: string[], names: Map<string, string>): Promise<void> {
  const api = desktop?.live;
  if (!api) return toast('Loading into Live works in the desktop app');
  if (!live.connected) return toast('Live is not connected – select “SampleBrowser” as Control Surface in Live’s preferences');
  const results = await api.load(ids);
  const ok = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);
  if (failed.length) toast(`Could not load ${names.get(failed[0].id) ?? 'file'}: ${failed[0].error}`);
  else toast(ok.length === 1 ? `Loaded into new track “${ok[0].track}”` : `Loaded ${ok.length} samples into new tracks`);
}
