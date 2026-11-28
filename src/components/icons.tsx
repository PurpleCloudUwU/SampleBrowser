import {
  AudioWaveform, Boxes, Circle, CircleDot, Clapperboard, Cloud, Disc, Disc3, Drum, Guitar, Hand, Mic, Music2,
  Piano, Radio, Repeat, SlidersHorizontal, Sparkle, Sparkles, Speaker, Waves, Zap, type LucideIcon,
} from 'lucide-react';
import type { FileType } from '../../shared/types';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Kicks: Disc3,
  Snares: Drum,
  Claps: Hand,
  Hats: Sparkle,
  Cymbals: Disc,
  Percussion: CircleDot,
  '808s': Speaker,
  'Drum Loops': Repeat,
  Bass: Waves,
  Leads: Zap,
  Plucks: Music2,
  Keys: Piano,
  Pads: Cloud,
  Synths: Radio,
  Guitar: Guitar,
  Vocals: Mic,
  FX: Sparkles,
  Loops: Repeat,
  MIDI: Piano,
};

export const categoryIcon = (name: string): LucideIcon => CATEGORY_ICONS[name] ?? Circle;

/** Stable hue per category so the default tiles are colourful but calm. */
export function categoryHue(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export const TYPE_ICONS: Record<FileType, LucideIcon> = {
  audio: AudioWaveform,
  midi: Piano,
  preset: SlidersHorizontal,
  rack: Boxes,
  clip: Clapperboard,
};

export function formatBadge(format: string, ext: string): string | null {
  switch (format) {
    case 'Serum 2': return 'S2';
    case 'Vital': return 'VT';
    case 'MIDI': return 'MID';
    case 'Rack': return 'ADG';
    case 'Live Preset': return 'ADV';
    case 'Live Clip': return 'ALC';
    case 'WAV': return null;
    default: return ext.toUpperCase();
  }
}

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="var(--accent)" />
      <rect x="6" y="10" width="2.4" height="5" rx="1.2" fill="var(--bg)" />
      <rect x="10.8" y="6" width="2.4" height="12" rx="1.2" fill="var(--bg)" />
      <rect x="15.6" y="8.5" width="2.4" height="7" rx="1.2" fill="var(--bg)" />
    </svg>
  );
}
