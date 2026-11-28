import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { PluginInfo, PluginKind, PluginsPayload } from '../shared/plugins';
import { LIVE_DEVICES } from '../shared/liveDevices';

/**
 * Plug-ins as Ableton Live knows them, read from a copy of Live's own plug-in database
 * (%LOCALAPPDATA%\Ableton\Live Database\Live-plugins-*.db). Live is never touched.
 */
const LIVE_DB_DIR = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Ableton', 'Live Database');
const CACHE_DIR = path.resolve(process.cwd(), 'data', 'cache');

const FORMATS: Record<string, string> = { vst3: 'VST3', vst: 'VST2', au: 'AU', clap: 'CLAP' };
const KINDS: Record<string, PluginKind> = { instr: 'instrument', audiofx: 'effect', midifx: 'midi' };
const GENERIC = new Set(['fx', 'instrument', 'instr', 'audio effect', 'effect']);

let cache: { mtime: number; payload: PluginsPayload } | null = null;
const paths = new Map<string, string>();

function newestDb(): string | null {
  if (!existsSync(LIVE_DB_DIR)) return null;
  const dbs = readdirSync(LIVE_DB_DIR)
    .filter((n) => /^Live-plugins-\d+\.db$/.test(n))
    .map((n) => path.join(LIVE_DB_DIR, n))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return dbs[0] ?? null;
}

export function pluginPath(id: string): string | undefined {
  return paths.get(id);
}

/** One list sorted by name: Live's built-in devices and third-party plug-ins together. */
function withLiveDevices(plugins: PluginInfo[]): PluginInfo[] {
  return [...LIVE_DEVICES, ...plugins].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export async function listPlugins(force = false): Promise<PluginsPayload> {
  const db = newestDb();
  if (!db) return { source: 'live', updated: null, plugins: withLiveDevices([]), error: "Ableton's plug-in database was not found" };
  const wal = db + '-wal';
  const mtime = Math.max(statSync(db).mtimeMs, existsSync(wal) ? statSync(wal).mtimeMs : 0);
  if (cache && cache.mtime === mtime && !force) return cache.payload;

  // Work on a copy so Live's open database is never locked or changed.
  mkdirSync(CACHE_DIR, { recursive: true });
  const copy = path.join(CACHE_DIR, path.basename(db));
  copyFileSync(db, copy);
  if (existsSync(wal)) copyFileSync(wal, copy + '-wal');
  else rmSync(copy + '-wal', { force: true });
  rmSync(copy + '-shm', { force: true });

  const { DatabaseSync } = await import('node:sqlite');
  const con = new DatabaseSync(copy);
  try {
    const rows = con
      .prepare(
        `select p.dev_identifier as id, p.name, p.vendor, p.version, p.subcategories, m.path
           from plugins p join plugin_modules m on m.module_id = p.module_id
          where p.enabled = 1`,
      )
      .all() as { id: string; name: string; vendor: string; version: string; subcategories: string; path: string }[];

    paths.clear();
    const seen = new Set<string>();
    const plugins: PluginInfo[] = [];
    for (const r of rows) {
      if (!r.id || seen.has(r.id)) continue;
      seen.add(r.id);
      const [, fmt = '', kind = ''] = r.id.split(':');
      const categories = (r.subcategories ?? '')
        .split('|')
        .map((c) => c.trim())
        .filter((c) => c && !GENERIC.has(c.toLowerCase()));
      paths.set(r.id, r.path);
      plugins.push({
        id: r.id,
        name: r.name || path.basename(r.path).replace(/\.(vst3|dll|clap)$/i, ''),
        vendor: r.vendor || 'Unknown',
        version: r.version ?? '',
        format: FORMATS[fmt] ?? fmt.toUpperCase(),
        kind: KINDS[kind] ?? (/instrument/i.test(r.subcategories ?? '') ? 'instrument' : 'effect'),
        categories: [...new Set(categories)],
        path: r.path,
      });
    }
    const payload: PluginsPayload = { source: 'live', updated: Math.round(mtime), plugins: withLiveDevices(plugins) };
    cache = { mtime, payload };
    return payload;
  } finally {
    con.close();
  }
}
