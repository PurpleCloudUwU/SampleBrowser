// Collects the preview at its original level (1:1, before loudness matching and the volume
// fader) into interleaved float32 stereo chunks
// of 1024 frames and posts them to the page, which forwards them to the VST3 plugin helper.
// After ~0.5 s of silence it stops posting, so an idle app sends nothing.
const FRAMES = 1024;
const SILENT_CHUNKS_BEFORE_PAUSE = 24;

class SampleBrowserTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(FRAMES * 2);
    this.pos = 0;
    this.silent = SILENT_CHUNKS_BEFORE_PAUSE + 1; // start idle
  }

  process(inputs) {
    const input = inputs[0];
    const left = input && input[0];
    const right = (input && input[1]) || left;
    const n = left ? left.length : 128;
    for (let i = 0; i < n; i++) {
      this.buf[this.pos * 2] = left ? left[i] : 0;
      this.buf[this.pos * 2 + 1] = right ? right[i] : 0;
      if (++this.pos === FRAMES) this.flush();
    }
    return true;
  }

  flush() {
    let peak = 0;
    for (let i = 0; i < this.buf.length; i++) {
      const a = Math.abs(this.buf[i]);
      if (a > peak) peak = a;
    }
    this.silent = peak < 1e-5 ? this.silent + 1 : 0;
    if (this.silent <= SILENT_CHUNKS_BEFORE_PAUSE) {
      const out = this.buf;
      this.port.postMessage(out.buffer, [out.buffer]);
      this.buf = new Float32Array(FRAMES * 2);
    }
    this.pos = 0;
  }
}

registerProcessor('sample-browser-tap', SampleBrowserTap);
