import type { FileType, Kind } from '../shared/types';

/**
 * Lowercase, separators → spaces, letter/digit runs split, padded with spaces for \b matching.
 * camelCase is matched both split ("SubBass" → "sub bass") and unsplit ("KicK" stays "kick").
 */
export function spaced(s: string): string {
  const split = s.replace(/([a-z])([A-Z])/g, '$1 $2');
  return split === s ? normalize(s) : normalize(s) + normalize(split).slice(1);
}

function normalize(s: string): string {
  return (
    ' ' +
    s
      .replace(/([a-zA-Z])(\d)/g, '$1 $2')
      .replace(/(\d)([a-zA-Z])/g, '$1 $2')
      .replace(/[_\-.()[\]{},+&!@#$%^=~'"]+/g, ' ')
      .toLowerCase()
      .replace(/\s+/g, ' ') +
    ' '
  );
}

const CATS: [string, RegExp][] = [
  ['808s', /\b808s?\b/],
  ['Kicks', /\b(kicks?|kck|bd|bassdrums?)\b/],
  ['Snares', /\b(snares?|snr|rims?|rimshots?)\b/],
  ['Claps', /\b(claps?|clp|snaps?)\b/],
  ['Hats', /\b(hi ?hats?|hats?|hh|hihats?)\b/],
  ['Cymbals', /\b(cymbals?|crash(es)?|rides?|splash(es)?)\b/],
  ['Percussion', /\b(percs?|percussion|shakers?|toms?|congas?|bongos?|tambourines?|tamb|claves?|cowbells?|woodblocks?|triangles?)\b/],
  ['Drum Loops', /\b(drums? loops?|breaks?|breakbeats?|top loops?|amen|grooves?|full drums?)\b/],
  ['Bass', /\b(bass(es)?|subs?|reese|wubs?|growls?)\b/],
  ['Leads', /\b(leads?)\b/],
  ['Plucks', /\b(plucks?)\b/],
  ['Keys', /\b(keys|piano|rhodes|organs?|bells?|epiano|wurli)\b/],
  ['Pads', /\b(pads?|atmos(phere)?s?|ambien(ce|t)|drones?|textures?)\b/],
  ['Vocals', /\b(vox|vocals?|voices?|chants?|acapellas?|adlibs?)\b/],
  ['FX', /\b(fx|sfx|risers?|impacts?|sweeps?|uplifters?|downlifters?|whoosh(es)?|transitions?|noises?|glitch(es)?|foley|stabs?)\b/],
  ['Synths', /\b(synths?|arps?|sequences?|seq)\b/],
  ['Guitar', /\b(guitars?|gtr)\b/],
];

/** Common preset-name prefixes like "LD - Darkness" or "BS - Vampire". */
const PREFIX: Record<string, string> = {
  ld: 'Leads', lead: 'Leads', bs: 'Bass', ba: 'Bass', bass: 'Bass', sub: 'Bass', pl: 'Plucks', pluck: 'Plucks',
  pd: 'Pads', pad: 'Pads', ky: 'Keys', kb: 'Keys', key: 'Keys', keys: 'Keys', sy: 'Synths', syn: 'Synths',
  synth: 'Synths', arp: 'Synths', sq: 'Synths', seq: 'Synths', fx: 'FX', sfx: 'FX', vox: 'Vocals', dr: 'Drum Loops',
  ep: 'Keys', br: 'Synths', brass: 'Synths', ch: 'Synths', chd: 'Synths', chord: 'Synths', gt: 'Guitar',
};

const DRUM_HITS = new Set(['808s', 'Kicks', 'Snares', 'Claps', 'Hats', 'Cymbals', 'Percussion']);

const TAG_WORDS = [
  'dark', 'bright', 'hard', 'soft', 'punchy', 'distorted', 'dirty', 'clean', 'wide', 'mono', 'stereo', 'analog',
  'vintage', 'lofi', 'acoustic', 'wet', 'dry', 'reverse', 'glitch', 'trap', 'house', 'dnb', 'dubstep', 'phonk',
  'jungle', 'riddim', 'techno', 'hardstyle', 'drill', 'garage', 'ukg', 'hyperpop', 'rage', 'jersey', 'vinyl',
  'tape', 'saturated', 'layered', 'growl', 'wobble', 'reese', 'fm', 'acid', 'metallic', 'airy', 'gritty', 'heavy',
  'tight', 'tonal', 'cinematic', 'chopped', 'pitched', 'processed', 'organic', 'neuro', 'deep', 'sustain', 'harmonic',
];
const TAG_ALIASES: Record<string, string> = { 'lo fi': 'lofi', reversed: 'reverse', rev: 'reverse', distortion: 'distorted' };
const TAG_RE = new RegExp(`\\b(${[...TAG_WORDS, ...Object.keys(TAG_ALIASES)].join('|')})\\b`, 'g');

export function parseBpm(raw: string, allowBare: boolean): number | null {
  const s = raw.replace(/_/g, ' ');
  const m = s.match(/(\d{2,3}(?:[.,]\d{1,2})?)\s*-?\s*bpm/i) ?? s.match(/bpm\s*-?\s*(\d{2,3}(?:[.,]\d{1,2})?)/i);
  if (m) {
    const v = parseFloat(m[1].replace(',', '.'));
    if (v >= 50 && v <= 250) return v;
  }
  if (!allowBare) return null;
  const bounded = ' ' + raw.replace(/[_\-()[\]{}.,+]/g, ' ') + ' ';
  for (const mm of bounded.matchAll(/\s(\d{2,3})(?=\s)/g)) {
    const v = Number(mm[1]);
    if (v >= 60 && v <= 200) return v;
  }
  return null;
}

/** Returns keys like "F#m", "Eb" or "C". Needs an accidental or a mode to avoid false hits like "Snare A". */
export function parseKey(raw: string): string | null {
  const s = ' ' + raw.replace(/[_\-.()[\]{},+]/g, ' ') + ' ';
  const re = /\s(?:key\s*(?:of\s*)?)?([A-Ga-g])\s?(#|♯|b|♭|[Ss]harp|[Ff]lat)?\s?([Mm]ajor|[Mm]inor|MAJOR|MINOR|[Mm]aj|[Mm]in|MAJ|MIN|m)?(?=\s)/g;
  for (const m of s.matchAll(re)) {
    const [, letter, acc, mode] = m;
    const keyword = /key/i.test(m[0]);
    if (!acc && !mode && !keyword) continue;
    // lowercase "am", "bm" are usually words, not keys
    if (letter === letter.toLowerCase() && !acc && (!mode || mode === 'm')) continue;
    const accidental = !acc ? '' : /^(#|♯|[Ss]harp)$/.test(acc) ? '#' : 'b';
    const minor = !!mode && /^m(in(or)?)?$/i.test(mode);
    return letter.toUpperCase() + accidental + (minor ? 'm' : '');
  }
  return null;
}

function category(rawName: string, nameS: string, dirS: string[], type: FileType): string | null {
  if (type === 'preset' || type === 'rack') {
    const first = rawName.trim().split(/[\s_\-]+/)[0]?.toLowerCase() ?? '';
    if (PREFIX[first]) return PREFIX[first];
  }
  for (const [c, re] of CATS) if (re.test(nameS)) return c;
  // Deepest folder first; skip the pack folder itself when there are deeper ones (pack names are often genres).
  const stop = dirS.length > 1 ? 1 : 0;
  for (let i = dirS.length - 1; i >= stop; i--) for (const [c, re] of CATS) if (re.test(dirS[i])) return c;
  if (/\bloops?\b/.test(nameS) || dirS.some((d) => /\bloops?\b/.test(d))) return 'Loops';
  if (type === 'midi') return 'MIDI';
  return null;
}

export interface Classification {
  bpm: number | null;
  key: string | null;
  kind: Kind | null;
  category: string | null;
  tags: string[];
}

export function classify(name: string, dir: string, type: FileType, rootId: string): Classification {
  const nameS = spaced(name);
  const dirS = dir ? dir.split('/').map(spaced) : [];
  const all = nameS + dirS.join(' ');

  const key = parseKey(name);
  const loopWord = /\bloops?\b/.test(all);
  const shotWord = /\b(one ?shots?|oneshots?|hits?|shots?)\b/.test(all);
  const bpm = type === 'audio' || type === 'midi' || type === 'clip' ? parseBpm(name, loopWord || !!key || rootId.startsWith('splice')) : null;
  const cat = category(name, nameS, dirS, type);

  let kind: Kind | null = null;
  if (type === 'audio') {
    const loopInName = /\bloops?\b/.test(nameS);
    if (loopInName) kind = 'loop';
    else if (shotWord && !loopWord) kind = 'oneshot';
    else if (loopWord) kind = 'loop';
    else if (bpm !== null) kind = 'loop';
    else if (cat && DRUM_HITS.has(cat)) kind = 'oneshot';
  }

  const tags = new Set<string>();
  for (const m of all.matchAll(TAG_RE)) {
    tags.add(TAG_ALIASES[m[1]] ?? m[1]);
    if (tags.size >= 5) break;
  }

  return { bpm, key, kind, category: cat, tags: [...tags] };
}
