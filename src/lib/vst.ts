import { useEffect, useSyncExternalStore } from 'react';
import { engine } from './audio';
import { desktop, type VstStatus } from './desktop';
import { useStore } from '../state/store';

let status: VstStatus = { state: 'stopped', detail: '' };
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const setStatus = (s: VstStatus) => {
  status = s;
  listeners.forEach((l) => l());
};

/** Status of the plugin helper, for the settings panel. */
export const useVstStatus = () => useSyncExternalStore(subscribe, () => status);
export const vstAvailable = () => !!desktop?.vst;

/**
 * Keeps the plugin helper in line with the settings: when on, the preview output is tapped
 * after the volume fader and streamed to the plugin (e.g. MiniMeters Audio-Server).
 */
export function useVstBridge() {
  const on = useStore((s) => s.settings.vstSend);
  const pluginPath = useStore((s) => s.settings.vstPath);

  useEffect(() => {
    const vst = desktop?.vst;
    if (!vst) return;
    vst.status().then(setStatus).catch(() => {});
    return vst.onStatus(setStatus);
  }, []);

  useEffect(() => {
    const vst = desktop?.vst;
    if (!vst) return;
    if (!on || !pluginPath.trim()) {
      engine.setTap(null);
      vst.stop();
      return;
    }
    vst.start(pluginPath.trim(), engine.sampleRate);
    engine.setTap((chunk) => vst.audio(chunk));
    return () => {
      engine.setTap(null);
      vst.stop();
    };
  }, [on, pluginPath]);
}
