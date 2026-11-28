import type { PluginInfo, PluginKind } from './plugins';

/**
 * Ableton Live 12 Suite's built-in devices. They are not in Live's plug-in database, so they are
 * listed here; loading goes through Live's own browser (Instruments / Audio Effects / MIDI Effects).
 * When the bridge is connected, the app adds whatever else Live's browser lists (e.g. Max for Live).
 */
const DEVICES: [string, PluginKind, string[]][] = [
  // instruments
  ['Analog', 'instrument', ['Synth']],
  ['Collision', 'instrument', ['Physical Modeling']],
  ['Drift', 'instrument', ['Synth']],
  ['Drum Rack', 'instrument', ['Drums', 'Rack']],
  ['Drum Sampler', 'instrument', ['Drums', 'Sampler']],
  ['Electric', 'instrument', ['Physical Modeling', 'Keys']],
  ['External Instrument', 'instrument', ['Utility']],
  ['Impulse', 'instrument', ['Drums', 'Sampler']],
  ['Instrument Rack', 'instrument', ['Rack']],
  ['Meld', 'instrument', ['Synth']],
  ['Operator', 'instrument', ['Synth', 'FM']],
  ['Sampler', 'instrument', ['Sampler']],
  ['Simpler', 'instrument', ['Sampler']],
  ['Tension', 'instrument', ['Physical Modeling']],
  ['Wavetable', 'instrument', ['Synth']],
  // audio effects
  ['Amp', 'effect', ['Distortion']],
  ['Audio Effect Rack', 'effect', ['Rack']],
  ['Auto Filter', 'effect', ['Filter']],
  ['Auto Pan-Tremolo', 'effect', ['Modulation']],
  ['Auto Shift', 'effect', ['Pitch']],
  ['Beat Repeat', 'effect', ['Delay', 'Glitch']],
  ['Cabinet', 'effect', ['Distortion']],
  ['Channel EQ', 'effect', ['EQ']],
  ['Chorus-Ensemble', 'effect', ['Modulation']],
  ['Compressor', 'effect', ['Dynamics']],
  ['Corpus', 'effect', ['Resonance']],
  ['Delay', 'effect', ['Delay']],
  ['Drum Buss', 'effect', ['Dynamics', 'Distortion']],
  ['Dynamic Tube', 'effect', ['Distortion']],
  ['Echo', 'effect', ['Delay']],
  ['EQ Eight', 'effect', ['EQ']],
  ['EQ Three', 'effect', ['EQ']],
  ['Erosion', 'effect', ['Distortion']],
  ['External Audio Effect', 'effect', ['Utility']],
  ['Filter Delay', 'effect', ['Delay', 'Filter']],
  ['Gate', 'effect', ['Dynamics']],
  ['Glue Compressor', 'effect', ['Dynamics']],
  ['Grain Delay', 'effect', ['Delay']],
  ['Hybrid Reverb', 'effect', ['Reverb']],
  ['Limiter', 'effect', ['Dynamics']],
  ['Looper', 'effect', ['Delay']],
  ['Multiband Dynamics', 'effect', ['Dynamics']],
  ['Overdrive', 'effect', ['Distortion']],
  ['Pedal', 'effect', ['Distortion']],
  ['Phaser-Flanger', 'effect', ['Modulation']],
  ['Redux', 'effect', ['Distortion', 'Lo-Fi']],
  ['Resonators', 'effect', ['Resonance']],
  ['Reverb', 'effect', ['Reverb']],
  ['Roar', 'effect', ['Distortion']],
  ['Saturator', 'effect', ['Distortion']],
  ['Shifter', 'effect', ['Pitch']],
  ['Spectral Resonator', 'effect', ['Resonance', 'Spectral']],
  ['Spectral Time', 'effect', ['Delay', 'Spectral']],
  ['Spectrum', 'effect', ['Utility']],
  ['Tuner', 'effect', ['Utility']],
  ['Utility', 'effect', ['Utility']],
  ['Vinyl Distortion', 'effect', ['Distortion', 'Lo-Fi']],
  ['Vocoder', 'effect', ['Modulation']],
  // MIDI effects
  ['Arpeggiator', 'midi', ['MIDI']],
  ['Chord', 'midi', ['MIDI']],
  ['MIDI Effect Rack', 'midi', ['MIDI', 'Rack']],
  ['Note Length', 'midi', ['MIDI']],
  ['Pitch', 'midi', ['MIDI']],
  ['Random', 'midi', ['MIDI']],
  ['Scale', 'midi', ['MIDI']],
  ['Velocity', 'midi', ['MIDI']],
];

export const liveDeviceId = (kind: PluginKind, name: string) => `live:${kind}:${name}`;

export function liveDevice(name: string, kind: PluginKind, categories: string[]): PluginInfo {
  return { id: liveDeviceId(kind, name), name, vendor: 'Ableton', version: '', format: 'Live', kind, categories, path: '' };
}

export const LIVE_DEVICES: PluginInfo[] = DEVICES.map(([name, kind, cats]) => liveDevice(name, kind, cats));
