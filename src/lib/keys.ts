const NOTES: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5, 'F#': 6, Gb: 6,
  G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11, 'B#': 0,
};

export const KEY_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export interface MusicKey {
  pc: number;
  minor: boolean;
}

const cache = new Map<string, MusicKey | null>();

export function parseKeyLabel(k: string | null | undefined): MusicKey | null {
  if (!k) return null;
  let hit = cache.get(k);
  if (hit !== undefined) return hit;
  const m = k.match(/^([A-G][#b]?)(m?)$/);
  hit = m && NOTES[m[1]] !== undefined ? { pc: NOTES[m[1]], minor: m[2] === 'm' } : null;
  cache.set(k, hit);
  return hit;
}

export const keyLabel = (k: MusicKey) => KEY_NAMES[k.pc] + (k.minor ? 'm' : '');

/** Camelot wheel position: minor = A, major = B. C major = 8B, A minor = 8A. */
export function camelot(k: MusicKey): { num: number; letter: 'A' | 'B' } {
  const majorPc = k.minor ? (k.pc + 3) % 12 : k.pc;
  return { num: (((majorPc * 7) % 12) + 7) % 12 + 1, letter: k.minor ? 'A' : 'B' };
}

export const camelotLabel = (k: MusicKey) => {
  const c = camelot(k);
  return `${c.num}${c.letter}`;
};

/** Same key, relative major/minor, or one step around the wheel. */
export function compatible(a: MusicKey, b: MusicKey): boolean {
  const ca = camelot(a);
  const cb = camelot(b);
  if (ca.num === cb.num) return true;
  if (ca.letter !== cb.letter) return false;
  const d = Math.abs(ca.num - cb.num);
  return d === 1 || d === 11;
}

/** Sort value that walks the Camelot wheel. */
export const keySortValue = (k: MusicKey | null) => (k ? camelot(k).num * 2 + (k.minor ? 0 : 1) : 999);
