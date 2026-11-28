type RGB = [number, number, number];

const hex = ([r, g, b]: RGB) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

export function hexToRgb(h: string): RGB {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hslToHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return hex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Dominant colours of an image (k-means on a 48×48 thumbnail), most common first. */
export async function extractPalette(src: Blob, k = 8): Promise<string[]> {
  const bmp = await createImageBitmap(src);
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const px: RGB[] = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128) px.push([data[i], data[i + 1], data[i + 2]]);
  if (!px.length) return [];

  const lum = (p: RGB) => p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11;
  const sorted = [...px].sort((a, b) => lum(a) - lum(b));
  let cents: RGB[] = Array.from({ length: k }, (_, i) => [...sorted[Math.floor(((i + 0.5) * sorted.length) / k)]] as RGB);
  let counts = new Array(k).fill(0);

  for (let iter = 0; iter < 10; iter++) {
    const sums = cents.map(() => [0, 0, 0]);
    counts = new Array(k).fill(0);
    for (const p of px) {
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = dist(p, cents[c]);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      counts[best]++;
      sums[best][0] += p[0];
      sums[best][1] += p[1];
      sums[best][2] += p[2];
    }
    cents = cents.map((c, i) => (counts[i] ? [sums[i][0] / counts[i], sums[i][1] / counts[i], sums[i][2] / counts[i]] : c) as RGB);
  }

  const ranked = cents.map((c, i) => ({ c, n: counts[i] })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const out: RGB[] = [];
  for (const { c } of ranked) if (!out.some((o) => dist(o, c) < 26)) out.push(c);
  return out.map(hex);
}

/** Make a colour readable as an accent on a dark UI. */
export function asAccent(h: string): string {
  const [hue, s, l] = rgbToHsl(hexToRgb(h));
  // Greys have no real hue: keep them neutral instead of pushing them to red.
  if (s < 0.12) return hslToHex(hue, s, Math.min(0.9, Math.max(0.72, l)));
  return hslToHex(hue, Math.max(s, 0.5), Math.min(0.78, Math.max(0.62, l)));
}

const vibrancy = (h: string, rank: number) => {
  const [, s, l] = rgbToHsl(hexToRgb(h));
  return s * (1 - Math.abs(l - 0.55)) * (1 - rank * 0.06);
};

/** Pick accent, waveform and panel tint from a palette. */
export function autoColors(palette: string[]): { accent: string; waveColor: string | null; tint: string } | null {
  if (!palette.length) return null;
  const byVibe = palette.map((h, i) => ({ h, v: vibrancy(h, i) })).sort((a, b) => b.v - a.v);
  const accent = asAccent(byVibe[0].h);
  const accentHue = rgbToHsl(hexToRgb(byVibe[0].h))[0];
  const second = byVibe.slice(1).find((x) => {
    const d = Math.abs(rgbToHsl(hexToRgb(x.h))[0] - accentHue);
    return Math.min(d, 360 - d) > 35 && x.v > 0.15;
  });
  const [th, ts] = rgbToHsl(hexToRgb(palette[0]));
  return { accent, waveColor: second ? asAccent(second.h) : null, tint: hslToHex(th, Math.min(ts, 0.6), ts < 0.12 ? 0.2 : 0.32) };
}
