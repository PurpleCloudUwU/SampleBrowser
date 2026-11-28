import { useEffect, useState, useSyncExternalStore } from 'react';
import { fileUrl } from './api';

export interface Analysis {
  duration: number;
  channels: number;
  rms: number;
  peak: number;
  /** min/max pairs, 64 bins, normalised to the file's own peak */
  mini: Float32Array;
}

export interface PlayOptions {
  loop: boolean;
  rate: number;
  gain: number;
}

interface Playing extends PlayOptions {
  id: string;
  src: AudioBufferSourceNode;
  gainNode: GainNode;
  /** unity-gain copy of the voice for the plugin tap */
  tapGain: GainNode;
  duration: number;
  anchorTime: number;
  anchorPos: number;
}

const MINI_BINS = 120;
const KEEP_BUFFERS = 10;
const MAX_MINI_BYTES = 60 * 1024 * 1024;

/** Min/max peaks per bin across all channels. */
export function computePeaks(buf: AudioBuffer, bins: number): Float32Array {
  const out = new Float32Array(bins * 2);
  const len = buf.length;
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const per = len / bins;
  const stride = Math.max(1, Math.floor(per / 256));
  for (let b = 0; b < bins; b++) {
    const start = Math.floor(b * per);
    const end = Math.min(len, Math.floor((b + 1) * per));
    let lo = 0;
    let hi = 0;
    for (const ch of chans) {
      for (let i = start; i < end; i += stride) {
        const v = ch[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    out[b * 2] = lo;
    out[b * 2 + 1] = hi;
  }
  return out;
}

export interface Envelope {
  min: Float32Array;
  max: Float32Array;
  rms: Float32Array;
  /** largest absolute sample, for normalising the drawing */
  peak: number;
}

/** Per-bin min/max (outline) and RMS (body), across all channels. */
export function computeEnvelope(buf: AudioBuffer, bins: number): Envelope {
  const min = new Float32Array(bins);
  const max = new Float32Array(bins);
  const rms = new Float32Array(bins);
  const len = buf.length;
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const per = len / bins;
  const stride = Math.max(1, Math.floor(per / 512));
  let peak = 0;
  for (let b = 0; b < bins; b++) {
    const start = Math.floor(b * per);
    const end = Math.min(len, Math.max(start + 1, Math.floor((b + 1) * per)));
    let lo = 0;
    let hi = 0;
    let sum = 0;
    let n = 0;
    for (const ch of chans) {
      for (let i = start; i < end; i += stride) {
        const v = ch[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        sum += v * v;
        n++;
      }
    }
    min[b] = lo;
    max[b] = hi;
    rms[b] = Math.sqrt(sum / Math.max(1, n));
    peak = Math.max(peak, hi, -lo);
  }
  return { min, max, rms, peak: peak || 1 };
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private meterBuf: Float32Array<ArrayBuffer> | null = null;
  private tapHandler: ((chunk: ArrayBuffer) => void) | null = null;
  /** sum of all voices at their original level (before loudness matching and the volume fader) */
  private tapBus: GainNode | null = null;
  private tapNode: AudioWorkletNode | null = null;
  private tapModule: Promise<void> | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private inflight = new Map<string, Promise<AudioBuffer>>();
  private analyses = new Map<string, Analysis | 'error'>();
  private analysisListeners = new Map<string, Set<() => void>>();
  private listeners = new Set<() => void>();
  private queue: string[] = [];
  private queued = new Set<string>();
  private active = 0;
  private playToken = 0;
  private volume = 0.8;
  playing: Playing | null = null;
  version = 0;

  private context(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      // Taps the output after the volume fader, for the level meter.
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.master.connect(this.analyser);
      this.meterBuf = new Float32Array(this.analyser.fftSize);
      this.tapBus = this.ctx.createGain();
      if (this.tapHandler) this.installTap().catch(() => {});
    }
    return this.ctx;
  }

  get sampleRate(): number {
    return this.context().sampleRate;
  }

  /**
   * Receive the preview at its original level (1:1, before loudness matching and the volume
   * fader) as interleaved float32 stereo chunks of 1024 frames, e.g. to feed a VST3 plugin.
   * Pass null to stop.
   */
  setTap(handler: ((chunk: ArrayBuffer) => void) | null) {
    this.tapHandler = handler;
    if (!handler) {
      if (this.tapNode) {
        this.tapBus?.disconnect(this.tapNode);
        this.tapNode.port.onmessage = null;
        this.tapNode = null;
      }
      return;
    }
    if (this.ctx) this.installTap().catch(() => {});
  }

  private async installTap() {
    if (!this.ctx || this.tapNode) return;
    this.tapModule ??= this.ctx.audioWorklet.addModule('/tap-worklet.js');
    await this.tapModule;
    if (!this.tapHandler || this.tapNode || !this.tapBus) return;
    const node = new AudioWorkletNode(this.ctx, 'sample-browser-tap', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
    });
    node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => this.tapHandler?.(e.data);
    this.tapBus.connect(node);
    this.tapNode = node;
  }

  /** Current output peak (linear, 1 = 0 dBFS), or 0 when nothing plays. */
  level(): number {
    if (!this.analyser || !this.meterBuf || !this.playing) return 0;
    this.analyser.getFloatTimeDomainData(this.meterBuf);
    let peak = 0;
    for (let i = 0; i < this.meterBuf.length; i++) {
      const a = Math.abs(this.meterBuf[i]);
      if (a > peak) peak = a;
    }
    return peak;
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };

  private emit() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  onAnalysis(id: string, cb: () => void): () => void {
    let set = this.analysisListeners.get(id);
    if (!set) this.analysisListeners.set(id, (set = new Set()));
    set.add(cb);
    return () => set!.delete(cb);
  }

  analysis(id: string): Analysis | 'error' | undefined {
    return this.analyses.get(id);
  }

  /** Fetches and decodes a file. `keep` puts it in the small LRU used for instant replay. */
  buffer(id: string, keep = false): Promise<AudioBuffer> {
    const hit = this.buffers.get(id);
    if (hit) {
      this.buffers.delete(id);
      this.buffers.set(id, hit);
      return Promise.resolve(hit);
    }
    let p = this.inflight.get(id);
    if (!p) {
      p = (async () => {
        const res = await fetch(fileUrl(id));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.arrayBuffer();
        const buf = await this.context().decodeAudioData(data);
        this.storeAnalysis(id, buf);
        return buf;
      })();
      this.inflight.set(id, p);
      p.catch(() => this.setAnalysis(id, 'error')).finally(() => this.inflight.delete(id));
    }
    if (keep) {
      p.then((buf) => {
        this.buffers.set(id, buf);
        while (this.buffers.size > KEEP_BUFFERS) this.buffers.delete(this.buffers.keys().next().value!);
      }).catch(() => {});
    }
    return p;
  }

  private storeAnalysis(id: string, buf: AudioBuffer) {
    if (this.analyses.get(id) && this.analyses.get(id) !== 'error') return;
    let sum = 0;
    let count = 0;
    let peak = 0;
    const stride = Math.max(1, Math.floor(buf.length / 200_000));
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < d.length; i += stride) {
        const v = d[i];
        sum += v * v;
        count++;
        const a = v < 0 ? -v : v;
        if (a > peak) peak = a;
      }
    }
    const mini = computePeaks(buf, MINI_BINS);
    if (peak > 0) for (let i = 0; i < mini.length; i++) mini[i] /= peak;
    this.setAnalysis(id, {
      duration: buf.duration,
      channels: buf.numberOfChannels,
      rms: Math.sqrt(sum / Math.max(1, count)),
      peak,
      mini,
    });
  }

  private setAnalysis(id: string, a: Analysis | 'error') {
    this.analyses.set(id, a);
    this.analysisListeners.get(id)?.forEach((cb) => cb());
  }

  /** Queue a background decode for the row waveform. Newest requests first (= what is on screen). */
  requestAnalysis(id: string, size: number) {
    if (this.analyses.has(id) || this.queued.has(id) || this.inflight.has(id)) return;
    if (size > MAX_MINI_BYTES) return;
    this.queued.add(id);
    this.queue.push(id);
    this.pump();
  }

  cancelAnalysis(id: string) {
    if (!this.queued.has(id)) return;
    this.queued.delete(id);
    const i = this.queue.lastIndexOf(id);
    if (i >= 0) this.queue.splice(i, 1);
  }

  private pump() {
    while (this.active < 3 && this.queue.length) {
      const id = this.queue.pop()!;
      this.queued.delete(id);
      this.active++;
      this.buffer(id)
        .catch(() => {})
        .finally(() => {
          this.active--;
          this.pump();
        });
    }
  }

  async play(id: string, offset: number, options: (a: Analysis | undefined) => PlayOptions): Promise<void> {
    const ctx = this.context();
    const token = ++this.playToken;
    if (ctx.state === 'suspended') await ctx.resume();
    const buf = await this.buffer(id, true);
    if (token !== this.playToken) return;
    this.stopSource();
    const a = this.analyses.get(id);
    const opts = options(a === 'error' ? undefined : a);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = opts.loop;
    src.playbackRate.value = opts.rate;
    const gainNode = ctx.createGain();
    gainNode.gain.value = opts.gain;
    src.connect(gainNode).connect(this.master!);
    // 1:1 copy for the plugin tap: same pitch/speed, but no loudness matching and no volume fader.
    const tapGain = ctx.createGain();
    src.connect(tapGain).connect(this.tapBus!);
    const start = Math.min(Math.max(0, offset), Math.max(0, buf.duration - 0.005));
    src.start(0, start);
    const p: Playing = { id, src, gainNode, tapGain, duration: buf.duration, anchorTime: ctx.currentTime, anchorPos: start, ...opts };
    src.onended = () => {
      if (this.playing === p) {
        this.playing = null;
        this.emit();
      }
    };
    this.playing = p;
    this.emit();
  }

  position(): number | null {
    const p = this.playing;
    if (!p || !this.ctx) return null;
    let pos = p.anchorPos + (this.ctx.currentTime - p.anchorTime) * p.rate;
    if (p.loop) pos %= p.duration;
    return Math.min(pos, p.duration);
  }

  /** Change loop/rate/gain of the running voice without restarting it. */
  update(opts: PlayOptions) {
    const p = this.playing;
    if (!p || !this.ctx) return;
    const pos = this.position() ?? 0;
    p.anchorPos = pos;
    p.anchorTime = this.ctx.currentTime;
    p.rate = opts.rate;
    p.loop = opts.loop;
    p.gain = opts.gain;
    p.src.loop = opts.loop;
    p.src.playbackRate.setValueAtTime(opts.rate, this.ctx.currentTime);
    p.gainNode.gain.setTargetAtTime(opts.gain, this.ctx.currentTime, 0.02);
    this.emit();
  }

  private stopSource() {
    const p = this.playing;
    if (!p) return;
    this.playing = null;
    p.src.onended = null;
    try {
      p.gainNode.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.008);
      p.tapGain.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.008);
      p.src.stop(this.ctx!.currentTime + 0.04);
    } catch {
      /* already stopped */
    }
  }

  stop() {
    this.playToken++;
    this.stopSource();
    this.emit();
  }

  setVolume(v: number) {
    this.volume = Math.min(2, Math.max(0, v));
    v = this.volume;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }
}

export const engine = new AudioEngine();

/** Re-renders on play/stop. */
export function usePlayback() {
  useSyncExternalStore(engine.subscribe, () => engine.version);
  return engine.playing;
}

/** Analysis for one id, re-rendering when it arrives. */
export function useAnalysis(id: string | null): Analysis | 'error' | undefined {
  const [, force] = useState(0);
  useEffect(() => {
    if (!id) return;
    return engine.onAnalysis(id, () => force((n) => n + 1));
  }, [id]);
  return id ? engine.analysis(id) : undefined;
}
