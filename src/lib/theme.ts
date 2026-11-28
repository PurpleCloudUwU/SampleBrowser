import { getImageBlob, setImage } from './images';
import { autoColors, extractPalette } from './palette';
import {
  addTheme, currentLook, DEFAULT_LOOK, getState, removeTheme, setSettings, toast, type Look, type ThemePreset,
} from '../state/store';
import { uid } from './format';

export const BUILTIN_THEMES: ThemePreset[] = [
  { id: 'violet', name: 'Violet', builtin: true, hasImage: false, look: { ...DEFAULT_LOOK } },
  { id: 'rose', name: 'Rose', builtin: true, hasImage: false, look: { ...DEFAULT_LOOK, accent: '#ff7cc0', tint: '#7a2a55', tintAmount: 0.14 } },
  { id: 'mint', name: 'Mint', builtin: true, hasImage: false, look: { ...DEFAULT_LOOK, accent: '#5ee3a1', waveColor: '#8fd8ff', tint: '#1e5a48', tintAmount: 0.14 } },
  { id: 'ice', name: 'Ice', builtin: true, hasImage: false, look: { ...DEFAULT_LOOK, accent: '#7cc8ff', tint: '#244a6e', tintAmount: 0.16 } },
  { id: 'ember', name: 'Ember', builtin: true, hasImage: false, look: { ...DEFAULT_LOOK, accent: '#ffa45c', waveColor: '#ff6f7d', tint: '#5e2a1a', tintAmount: 0.14 } },
];

/** Set a new background image and pull its colours. */
export async function setBackground(file: Blob | null): Promise<void> {
  await setImage('bg', file);
  if (!file) {
    setSettings({ palette: [] });
    return;
  }
  try {
    setSettings({ palette: await extractPalette(file) });
  } catch {
    setSettings({ palette: [] });
  }
}

/** For images set before palettes existed. */
export async function ensurePalette(bgUrl: string | undefined): Promise<void> {
  if (!bgUrl || getState().settings.palette.length) return;
  const blob = await fetch(bgUrl).then((r) => r.blob());
  setSettings({ palette: await extractPalette(blob) });
}

export function applyAutoColors(): void {
  const c = autoColors(getState().settings.palette);
  if (!c) return toast('Choose a background image first');
  setSettings({ accent: c.accent, waveColor: c.waveColor, tint: c.tint, tintAmount: Math.max(getState().settings.tintAmount, 0.14) });
  toast('Colors taken from your image');
}

export async function saveCurrentTheme(name: string): Promise<void> {
  const id = uid();
  const bg = await getImageBlob('bg');
  if (bg) await setImage(`theme:${id}`, bg, 1600);
  addTheme({ id, name, look: currentLook(), hasImage: !!bg });
  toast(`Saved theme “${name}”`);
}

export async function applyTheme(t: ThemePreset): Promise<void> {
  const look: Look = { ...DEFAULT_LOOK, ...t.look };
  setSettings(look);
  if (t.builtin) return; // built-ins only change colours and keep your image
  if (t.hasImage) {
    const blob = await getImageBlob(`theme:${t.id}`);
    if (blob) await setImage('bg', blob);
  } else {
    await setImage('bg', null);
  }
}

export async function deleteTheme(t: ThemePreset): Promise<void> {
  removeTheme(t.id);
  if (t.hasImage) await setImage(`theme:${t.id}`, null);
}
