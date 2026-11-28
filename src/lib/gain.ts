/** Preview volume: linear gain 0…2 (+6 dB headroom), shown on a fader with a cubic taper like a mixer. */
export const MAX_GAIN = 2;

export const posToGain = (p: number) => Math.pow(Math.min(1, Math.max(0, p)), 3) * MAX_GAIN;
export const gainToPos = (g: number) => Math.cbrt(Math.min(MAX_GAIN, Math.max(0, g)) / MAX_GAIN);
export const gainToDb = (g: number) => (g <= 0.0001 ? -Infinity : 20 * Math.log10(g));
export const dbToGain = (db: number) => Math.pow(10, db / 20);

export function fmtDb(g: number): string {
  const db = gainToDb(g);
  if (db === -Infinity) return '−∞ dB';
  const r = Math.round(db * 10) / 10;
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(1)} dB`;
}

/** Fader position of 0 dB. */
export const UNITY_POS = gainToPos(1);
