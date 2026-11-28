import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { computeEnvelope, engine, useAnalysis, usePlayback, type Envelope } from '../lib/audio';
import { hexToRgb, hslToHex, rgbToHsl } from '../lib/palette';
import { useStore } from '../state/store';
import type { LibraryItem } from '../../shared/types';

function setupCanvas(canvas: HTMLCanvasElement, w: number, h: number) {
  const dpr = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

/** Lighter / darker variant of a hex colour (falls back to the input for non-hex values). */
function shade(color: string, dl: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const [h, s, l] = rgbToHsl(hexToRgb(color));
  return hslToHex(h, s, Math.min(0.95, Math.max(0.05, l + dl)));
}

const rgba = (hex: string, a: number) => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
};

/** Row waveform: decoded lazily while the row is on screen, drawn as a filled outline. */
export const MiniWave = memo(function MiniWave({ item, color }: { item: LibraryItem; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const a = useAnalysis(item.id);

  useEffect(() => {
    if (item.type !== 'audio') return;
    engine.requestAnalysis(item.id, item.size);
    return () => engine.cancelAnalysis(item.id);
  }, [item.id, item.type, item.size]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const w = 52;
    const h = 18;
    const ctx = setupCanvas(c, w, h);
    const mid = h / 2;
    if (!a || a === 'error') {
      ctx.fillStyle = 'rgb(255 255 255 / .08)';
      ctx.fillRect(0, mid - 0.5, w, 1);
      return;
    }
    const bins = a.mini.length / 2;
    const step = w / (bins - 1);
    const amp = mid - 0.5;
    ctx.beginPath();
    ctx.moveTo(0, mid - Math.max(a.mini[1], 0.02) * amp);
    for (let i = 1; i < bins; i++) ctx.lineTo(i * step, mid - Math.max(a.mini[i * 2 + 1], 0.02) * amp);
    for (let i = bins - 1; i >= 0; i--) ctx.lineTo(i * step, mid - Math.min(a.mini[i * 2], -0.02) * amp);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, shade(color, 0.12));
    g.addColorStop(0.5, color);
    g.addColorStop(1, shade(color, 0.12));
    ctx.fillStyle = g;
    ctx.fill();
  }, [a, color]);

  return <canvas ref={ref} className="miniwave" style={{ width: 52, height: 18 }} aria-hidden="true" />;
});

function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return m ? `${m}:${sec.toFixed(2).padStart(5, '0')}` : `${sec.toFixed(2)}s`;
}

/**
 * Draws one colour layer of the waveform: the min/max outline (lighter) and the RMS body (solid).
 * One column per device pixel, so short transients stay visible.
 */
function renderLayer(env: Envelope, wPx: number, hPx: number, color: string, outlineAlpha: number, bodyAlpha: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = wPx;
  c.height = hPx;
  const ctx = c.getContext('2d')!;
  const mid = hPx / 2;
  const amp = mid - 2;
  const n = env.max.length;
  const x = (i: number) => (i / (n - 1)) * wPx;
  const norm = 1 / env.peak;

  ctx.beginPath();
  ctx.moveTo(0, mid - env.max[0] * norm * amp);
  for (let i = 1; i < n; i++) ctx.lineTo(x(i), mid - Math.max(env.max[i] * norm, 0.004) * amp);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(x(i), mid - Math.min(env.min[i] * norm, -0.004) * amp);
  ctx.closePath();
  const outline = ctx.createLinearGradient(0, 0, 0, hPx);
  outline.addColorStop(0, rgba(shade(color, 0.1), outlineAlpha));
  outline.addColorStop(0.5, rgba(shade(color, -0.06), outlineAlpha));
  outline.addColorStop(1, rgba(shade(color, 0.1), outlineAlpha));
  ctx.fillStyle = outline;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, mid - env.rms[0] * norm * amp);
  for (let i = 1; i < n; i++) ctx.lineTo(x(i), mid - env.rms[i] * norm * amp);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(x(i), mid + env.rms[i] * norm * amp);
  ctx.closePath();
  ctx.fillStyle = rgba(shade(color, -0.04), bodyAlpha);
  ctx.fill();

  ctx.fillStyle = rgba(color, Math.min(1, outlineAlpha + 0.1));
  ctx.fillRect(0, Math.round(mid) - 0.5, wPx, 1);
  return c;
}

/** Big waveform in the detail panel. Click to jump, playhead follows playback, beat grid for loops. */
export function Waveform({ item, color, bpm, onSeek }: { item: LibraryItem; color: string; bpm: number | null; onSeek: (fraction: number) => void }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [buf, setBuf] = useState<AudioBuffer | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const playing = usePlayback();
  const isPlaying = playing?.id === item.id;
  const pausedAt = useStore((s) => (s.paused?.id === item.id ? s.paused.pos : null));
  const height = 84;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

  useEffect(() => {
    let alive = true;
    setBuf(null);
    setFailed(false);
    engine
      .buffer(item.id, true)
      .then((b) => alive && setBuf(b))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [item.id]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Static layers, rebuilt only when the file, size or colour changes.
  const layers = useMemo(() => {
    if (!buf || !width) return null;
    const wPx = Math.round(width * dpr);
    const hPx = Math.round(height * dpr);
    const env = computeEnvelope(buf, wPx);
    return {
      base: renderLayer(env, wPx, hPx, color, 0.5, 0.72),
      played: renderLayer(env, wPx, hPx, shade(color, 0.08), 0.85, 1),
    };
  }, [buf, width, color, dpr]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !width) return;
    let raf = 0;

    const draw = () => {
      const ctx = setupCanvas(canvas, width, height);
      if (!buf || !layers) {
        ctx.fillStyle = 'rgb(255 255 255 / .07)';
        ctx.fillRect(0, height / 2 - 0.5, width, 1);
        return;
      }
      const dur = buf.duration;

      // Beat grid (bars brighter), only when it would not turn into a blur.
      if (bpm && bpm > 0) {
        const beat = 60 / bpm;
        const beats = Math.floor(dur / beat + 0.001);
        if (beats >= 2 && beats <= width / 5) {
          for (let b = 1; b < beats + 1; b++) {
            const x = Math.round((b * beat / dur) * width) + 0.5;
            if (x >= width) break;
            ctx.fillStyle = b % 4 === 0 ? 'rgb(255 255 255 / .16)' : 'rgb(255 255 255 / .06)';
            ctx.fillRect(x, 0, 1, height);
          }
        }
      }

      ctx.drawImage(layers.base, 0, 0, width, height);
      // While paused, keep the played part lit up to where it stopped.
      const pos = isPlaying ? engine.position() : pausedAt;
      const played = pos != null ? Math.min(1, pos / dur) : -1;
      if (played > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, played * width, height);
        ctx.clip();
        ctx.drawImage(layers.played, 0, 0, width, height);
        ctx.restore();
      }

      if (hover != null) {
        const hx = Math.round(hover * width);
        ctx.fillStyle = 'rgb(255 255 255 / .45)';
        ctx.fillRect(hx, 0, 1, height);
        const label = fmtTime(hover * dur);
        ctx.font = '500 10px "Inter Variable", "Segoe UI", sans-serif';
        const tw = ctx.measureText(label).width + 8;
        const lx = Math.min(width - tw - 2, Math.max(2, hx + 4));
        ctx.fillStyle = 'rgba(12, 10, 18, 0.85)';
        ctx.beginPath();
        ctx.roundRect(lx, 3, tw, 15, 4);
        ctx.fill();
        ctx.fillStyle = '#ece9f5';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, lx + 4, 10.5);
      }
      if (played >= 0) {
        ctx.fillStyle = isPlaying ? '#fff' : 'rgba(255, 255, 255, 0.55)';
        ctx.fillRect(Math.round(played * width), 0, 1.5, height);
      }
      if (isPlaying) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [buf, layers, width, isPlaying, pausedAt, hover, bpm]);

  const fractionAt = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };

  return (
    <div
      ref={wrapRef}
      className="waveform"
      style={{ height }}
      onMouseMove={(e) => setHover(fractionAt(e))}
      onMouseLeave={() => setHover(null)}
      onClick={(e) => onSeek(fractionAt(e))}
      title="Click to play from here"
    >
      <canvas ref={canvasRef} style={{ width: '100%', height }} />
      {failed && <div className="waveform-msg">Could not decode this file</div>}
    </div>
  );
}
