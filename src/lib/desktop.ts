import type { LibraryItem } from '../../shared/types';
import { idsForPaths } from './api';
import { engine } from './audio';

export interface LiveState {
  connected: boolean;
  tempo?: number;
  playing?: boolean;
  root_note?: number;
  scale_name?: string;
  /** Live's "Scale" switch: when off, the set has no key */
  scale_mode?: boolean;
}

export interface VstStatus {
  state: 'stopped' | 'starting' | 'running' | 'error';
  detail: string;
}

/** Internal drag of sample ids (browser tab, and folders inside the desktop app). */
export const DRAG_TYPE = 'application/x-sample-ids';

interface DesktopBridge {
  isElectron: true;
  startDrag(ids: string[], iconDataUrl: string): void;
  prefetchPaths(ids: string[]): void;
  /** missing in desktop shells started before v0.8 */
  startPluginDrag?(id: string, iconDataUrl: string): void;
  prefetchPluginFile?(id: string): void;
  pathForFile(file: File): string;
  setAlwaysOnTop(on: boolean): void;
  trash(ids: string[]): Promise<{ trashed: string[]; failed: { id: string; error: string }[] }>;
  log(msg: string): void;
  /** missing in desktop shells started before v0.8.2 */
  onToast?(cb: (text: string) => void): () => void;
  /** missing in desktop shells started before v0.6 */
  live?: {
    state(): Promise<LiveState>;
    onState(cb: (s: LiveState) => void): () => void;
    load(ids: string[]): Promise<{ id: string; ok: boolean; track?: string; error?: string }[]>;
    reload(): Promise<unknown>;
    probe(): Promise<unknown>;
    /** missing in desktop shells started before v0.7 */
    call?(op: string, params: Record<string, unknown>): Promise<unknown>;
  };
  /** missing in desktop shells started before v0.5 */
  vst?: {
    start(pluginPath: string, sampleRate: number): void;
    stop(): void;
    audio(chunk: ArrayBuffer): void;
    status(): Promise<VstStatus>;
    onStatus(cb: (s: VstStatus) => void): () => void;
  };
  window: {
    minimize(): void;
    toggleMaximize(): void;
    close(): void;
    /** missing in desktop shells started before v0.3.1 */
    dockLeft?(): void;
    /** save the current window position as the dock position */
    setDock?(): Promise<{ x: number; y: number; width: number; height: number } | null>;
    /** forget the saved position: dock goes back to the left edge of the main monitor */
    resetDock?(): Promise<unknown>;
    isMaximized(): Promise<boolean>;
    onMaximized(cb: (maximized: boolean) => void): () => void;
  };
}

/** Present only inside the desktop app (see electron/preload.cjs). */
export const desktop: DesktopBridge | null = (window as unknown as { electron?: DesktopBridge }).electron ?? null;

/** True if a drag carries something a crate can take. */
export function acceptsSamples(dt: DataTransfer): boolean {
  return dt.types.includes(DRAG_TYPE) || (!!desktop && dt.types.includes('Files'));
}

/** Sample ids from a drop: internal ids, or real files that belong to the library. */
export async function idsFromDrop(dt: DataTransfer): Promise<string[]> {
  const raw = dt.getData(DRAG_TYPE);
  if (raw) return JSON.parse(raw);
  if (!desktop || !dt.files.length) return [];
  const paths = Array.from(dt.files).map((f) => desktop.pathForFile(f)).filter(Boolean);
  return paths.length ? idsForPaths(paths) : [];
}

/** Drag picture for a plug-in: name and vendor. */
export function pluginDragIcon(name: string, vendor: string, accent: string): string {
  const w = 220;
  const h = 40;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = w * dpr;
  c.height = h * dpr;
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  g.fillStyle = 'rgba(24, 21, 31, 0.94)';
  g.beginPath();
  g.roundRect(0.5, 0.5, w - 1, h - 1, 8);
  g.fill();
  g.fillStyle = accent;
  g.beginPath();
  g.roundRect(8, 8, 24, 24, 6);
  g.fill();
  g.textBaseline = 'middle';
  g.fillStyle = '#ece9f5';
  g.font = '500 12px "Inter Variable", "Segoe UI", sans-serif';
  g.fillText(name.length > 26 ? name.slice(0, 25) + '…' : name, 42, 15);
  g.fillStyle = '#a29db4';
  g.font = '400 10.5px "Inter Variable", "Segoe UI", sans-serif';
  g.fillText(vendor, 42, 28);
  return c.toDataURL('image/png');
}

/** Small picture that follows the cursor during a real file drag: waveform + name. */
export function dragIcon(item: LibraryItem, count: number, accent: string): string {
  const w = 220;
  const h = 40;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = w * dpr;
  c.height = h * dpr;
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  g.fillStyle = 'rgba(24, 21, 31, 0.94)';
  g.beginPath();
  g.roundRect(0.5, 0.5, w - 1, h - 1, 8);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.15)';
  g.stroke();

  const a = engine.analysis(item.id);
  g.fillStyle = accent;
  if (a && a !== 'error') {
    const bins = a.mini.length / 2;
    for (let i = 0; i < bins; i++) {
      const top = 20 - a.mini[i * 2 + 1] * 12;
      const bottom = 20 - a.mini[i * 2] * 12;
      g.fillRect(10 + (i * 44) / bins, top, 0.6, Math.max(1, bottom - top));
    }
  } else {
    g.fillRect(10, 19.5, 44, 1);
  }

  g.fillStyle = '#ece9f5';
  g.font = '500 12px "Inter Variable", "Segoe UI", sans-serif';
  g.textBaseline = 'middle';
  const label = count > 1 ? `${item.name} +${count - 1}` : item.name;
  let text = label;
  while (g.measureText(text).width > w - 76 && text.length > 4) text = text.slice(0, -2);
  g.fillText(text === label ? text : text + '…', 64, 20);
  return c.toDataURL('image/png');
}
