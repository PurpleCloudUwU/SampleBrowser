import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { PluginInfo } from '../shared/plugins';

/**
 * Small Live device presets (.adv) so a plug-in or built-in device can be dragged into Live like a file.
 * They hold only the device's identity, so Live opens it in its default state.
 *
 * VST3: Live identifies the plug-in by its 16-byte class id, stored as four signed big-endian int32
 * ("Fields"), plus DeviceType 1 = instrument / 2 = effect (checked against the user's own sets).
 */
const OUT_DIR = path.resolve(process.cwd(), 'data', 'cache', 'adv');
const CORE_DEVICES = 'C:\\ProgramData\\Ableton\\Live 12 Suite\\Resources\\Core Library\\Devices';

const HEADER =
  '<?xml version="1.0" encoding="UTF-8"?>\n<Ableton MajorVersion="5" MinorVersion="12.0_12402" SchemaChangeCount="1" Creator="Ableton Live 12.4" Revision="">\n';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const safeName = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'Device';

function vst3Fields(devId: string): number[] | null {
  const hex = devId.split(':').pop()?.replace(/-/g, '') ?? '';
  if (!/^[0-9a-f]{32}$/i.test(hex)) return null;
  return [0, 8, 16, 24].map((i) => {
    const u = parseInt(hex.slice(i, i + 8), 16);
    return u > 0x7fffffff ? u - 0x100000000 : u;
  });
}

function vst3Xml(p: PluginInfo): string | null {
  const fields = vst3Fields(p.id);
  if (!fields) return null;
  const uid = fields.map((v, i) => `\t\t\t\t\t<Fields.${i} Value="${v}" />`).join('\n');
  const type = p.kind === 'instrument' ? 1 : 2;
  // Root device element without an Id attribute, exactly like Live's own presets.
  return `${HEADER}\t<PluginDevice>
\t\t<On>
\t\t\t<Manual Value="true" />
\t\t</On>
\t\t<SourceContext>
\t\t\t<Value>
\t\t\t\t<BranchSourceContext Id="0">
\t\t\t\t\t<OriginalFileRef />
\t\t\t\t\t<BrowserContentPath Value="query:Everything#${esc(p.name)}" />
\t\t\t\t\t<LocalFiltersJson Value="" />
\t\t\t\t\t<PresetRef />
\t\t\t\t\t<BranchDeviceId Value="${esc(p.id)}" />
\t\t\t\t</BranchSourceContext>
\t\t\t</Value>
\t\t</SourceContext>
\t\t<PluginDesc>
\t\t\t<Vst3PluginInfo Id="0">
\t\t\t\t<IsPlaceholderDevice Value="false" />
\t\t\t\t<Name Value="${esc(p.name)}" />
\t\t\t\t<Uid>
${uid}
\t\t\t\t</Uid>
\t\t\t\t<DeviceType Value="${type}" />
\t\t\t</Vst3PluginInfo>
\t\t</PluginDesc>
\t</PluginDevice>
</Ableton>
`;
}

/** XML element name of a built-in device ("Compressor" → "Compressor2"), read from one of its Core Library presets. */
const tagCache = new Map<string, string | null>();
function builtinTag(p: PluginInfo): string | null {
  const key = `${p.kind}:${p.name}`;
  if (tagCache.has(key)) return tagCache.get(key)!;
  const category = p.kind === 'instrument' ? 'Instruments' : p.kind === 'midi' ? 'MIDI Effects' : 'Audio Effects';
  const dir = path.join(CORE_DEVICES, category, p.name);
  let tag: string | null = null;
  const find = (d: string, depth: number): string | null => {
    if (!existsSync(d) || depth > 3) return null;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isFile() && /\.adv$/i.test(e.name)) return full;
      if (e.isDirectory()) {
        const hit = find(full, depth + 1);
        if (hit) return hit;
      }
    }
    return null;
  };
  const sample = find(dir, 0);
  if (sample) {
    try {
      const xml = gunzipSync(readFileSync(sample)).toString('utf8');
      tag = xml.match(/<Ableton[^>]*>\s*<(\w+)/)?.[1] ?? null;
    } catch {
      tag = null;
    }
  }
  tagCache.set(key, tag);
  return tag;
}

function builtinXml(p: PluginInfo): string | null {
  const tag = builtinTag(p);
  if (!tag) return null;
  return `${HEADER}\t<${tag}>\n\t\t<On>\n\t\t\t<Manual Value="true" />\n\t\t</On>\n\t</${tag}>\n</Ableton>\n`;
}

/**
 * Live refuses dropped preset files for third-party plug-ins (tested: it never even tries to create
 * them), while built-in devices load fine. So a plug-in is dragged as a built-in stand-in named
 * "Loading <plug-in>"; the Live bridge then swaps it for the real plug-in at the same spot.
 */
const STAND_IN: Record<PluginInfo['kind'], { name: string; kind: PluginInfo['kind'] }> = {
  instrument: { name: 'Simpler', kind: 'instrument' },
  effect: { name: 'Utility', kind: 'effect' },
  midi: { name: 'Pitch', kind: 'midi' },
};

export function placeholderPreset(p: PluginInfo): { file: string; name: string } | null {
  const standIn = STAND_IN[p.kind];
  const xml = builtinXml({ ...p, name: standIn.name, kind: standIn.kind, format: 'Live' });
  if (!xml) return null;
  const dir = path.join(OUT_DIR, 'drop');
  mkdirSync(dir, { recursive: true });
  // Clean up stand-ins from earlier drags.
  for (const f of readdirSync(dir)) {
    try {
      rmSync(path.join(dir, f), { force: true });
    } catch {
      /* in use: leave it */
    }
  }
  const token = Math.random().toString(36).slice(2, 6);
  const name = `Loading ${safeName(p.name)} ${token}`; // Live names the device after the file
  const file = path.join(dir, `${name}.adv`);
  writeFileSync(file, gzipSync(Buffer.from(xml, 'utf8')));
  return { file, name };
}

/** Path of a ready-to-drag .adv for the plug-in / device, or null if it cannot be described. */
export function devicePresetFile(p: PluginInfo): string | null {
  const xml = p.format === 'Live' ? builtinXml(p) : p.format === 'VST3' ? vst3Xml(p) : null;
  if (!xml) return null;
  // One folder per device, so the file can carry the plain name (Live shows it on the device).
  const dir = path.join(OUT_DIR, p.format === 'Live' ? `live-${p.kind}` : `vst3-${p.id.split(':').pop()!.slice(0, 13)}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${safeName(p.name)}.adv`);
  const data = gzipSync(Buffer.from(xml, 'utf8'));
  if (!existsSync(file) || !readFileSync(file).equals(data)) writeFileSync(file, data);
  return file;
}
