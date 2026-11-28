import { promises as fs, readFileSync, existsSync, watch, type FSWatcher } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import type { FileType, LibraryItem, LibraryPayload, LibraryRoot } from '../shared/types';
import { classify } from './classify';

const EXT: Record<string, { type: FileType; format: string }> = {
  '.wav': { type: 'audio', format: 'WAV' },
  '.aif': { type: 'audio', format: 'AIFF' },
  '.aiff': { type: 'audio', format: 'AIFF' },
  '.mp3': { type: 'audio', format: 'MP3' },
  '.flac': { type: 'audio', format: 'FLAC' },
  '.ogg': { type: 'audio', format: 'OGG' },
  '.mid': { type: 'midi', format: 'MIDI' },
  '.midi': { type: 'midi', format: 'MIDI' },
  '.serumpreset': { type: 'preset', format: 'Serum 2' },
  '.vital': { type: 'preset', format: 'Vital' },
  '.adg': { type: 'rack', format: 'Rack' },
  '.adv': { type: 'rack', format: 'Live Preset' },
  '.alc': { type: 'clip', format: 'Live Clip' },
};

const SKIP_DIRS = new Set(['__macosx', 'ableton folder info', 'backup', '.git']);

interface RootConfig {
  id: string;
  label: string;
  path: string;
  only?: string[];
}

function loadConfig(): RootConfig[] {
  const file = path.resolve(process.cwd(), 'library.config.json');
  const raw = JSON.parse(readFileSync(file, 'utf8')) as { roots: RootConfig[] };
  return raw.roots.map((r) => ({
    ...r,
    path: path.normalize(r.path.replace(/^~(?=$|[\\/])/, os.homedir())),
    only: r.only?.map((e) => e.toLowerCase()),
  }));
}

const paths = new Map<string, string>();
let cache: LibraryPayload | null = null;
let pending: Promise<LibraryPayload> | null = null;

/* ---------- saved index: the list is there at once after a start, the scan runs behind it ---------- */

const INDEX_FILE = path.resolve(process.cwd(), 'data', 'cache', 'library.json');
/** Bump when LibraryItem changes shape, so an old saved index is not used. */
const INDEX_VERSION = 1;
const configKey = (roots: RootConfig[]) => JSON.stringify(roots);

interface SavedIndex {
  v: number;
  config: string;
  payload: LibraryPayload;
  paths: Record<string, string>;
}

let diskTried = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;

/** Write the index (debounced, atomically) so the next start can show it without scanning. */
function saveIndex() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    if (!cache) return;
    const data: SavedIndex = { v: INDEX_VERSION, config: configKey(loadConfig()), payload: cache, paths: Object.fromEntries(paths) };
    const tmp = INDEX_FILE + '.tmp';
    try {
      await fs.mkdir(path.dirname(INDEX_FILE), { recursive: true });
      await fs.writeFile(tmp, JSON.stringify(data));
      await fs.rename(tmp, INDEX_FILE);
    } catch {
      /* best effort: the next start just scans */
    }
  }, 1000);
}

async function readSavedIndex(roots: RootConfig[]): Promise<SavedIndex | null> {
  try {
    const saved = JSON.parse(await fs.readFile(INDEX_FILE, 'utf8')) as SavedIndex;
    if (saved.v !== INDEX_VERSION || saved.config !== configKey(roots) || !Array.isArray(saved.payload?.items)) return null;
    return saved;
  } catch {
    return null;
  }
}

/** First request after a start: the index saved last time, then a scan in the background. */
async function fromDiskOrScan(): Promise<LibraryPayload> {
  diskTried = true;
  const roots = loadConfig();
  const saved = await readSavedIndex(roots);
  if (!saved) return scan();
  for (const root of roots) rootPaths.set(root.id, root.path);
  paths.clear();
  for (const [id, abs] of Object.entries(saved.paths)) paths.set(id, abs);
  cache = saved.payload;
  // A moment later, so the page and its first requests are served before the disk gets busy.
  setTimeout(() => {
    if (!pending) pending = refreshInBackground().finally(() => (pending = null));
  }, 2000);
  return cache;
}

/** Rescan behind the saved index; open windows hear about it only if something changed. */
async function refreshInBackground(): Promise<LibraryPayload> {
  const before = cache!;
  const known = new Map(before.items.map((it) => [it.id, it]));
  const next = await scan(known);
  const changedRoots = new Set<string>();
  let added = 0;
  for (const it of next.items) {
    const old = known.get(it.id);
    known.delete(it.id);
    if (!old) added++;
    if (!old || JSON.stringify(old) !== JSON.stringify(it)) changedRoots.add(it.root);
  }
  for (const it of known.values()) changedRoots.add(it.root); // left over = removed
  const removed = known.size;
  if (changedRoots.size) changeListener?.({ added, removed, roots: [...changedRoots] });
  return next;
}

const rootPaths = new Map<string, string>();

export function filePath(id: string): string | undefined {
  return paths.get(id);
}

/** Stable id for a file: same path → same id across rescans. */
export const idForPath = (abs: string) => crypto.createHash('sha1').update(path.normalize(abs).toLowerCase()).digest('hex').slice(0, 16);

/** Drop files from the cached index after they were deleted, without a full rescan. */
export function forgetItems(ids: string[]): number {
  if (!cache) return 0;
  const gone = new Set(ids.filter((id) => paths.has(id)));
  for (const id of gone) paths.delete(id);
  cache = { ...cache, items: cache.items.filter((it) => !gone.has(it.id)) };
  if (gone.size) saveIndex();
  return gone.size;
}

/** Ids for absolute paths that are part of the library (e.g. files dropped back onto the app). */
export function idsForPaths(list: string[]): string[] {
  return list.map(idForPath).filter((id) => paths.has(id));
}

/** Absolute path of a library folder, or undefined if it would leave its root. */
export function folderPath(rootId: string, dir: string): string | undefined {
  const root = rootPaths.get(rootId);
  if (!root) return undefined;
  const abs = path.resolve(root, ...dir.split('/').filter(Boolean));
  const rel = path.relative(root, abs);
  return rel.startsWith('..') || path.isAbsolute(rel) ? undefined : abs;
}

export function getLibrary(rescan = false): Promise<LibraryPayload> {
  if (cache && !rescan) return Promise.resolve(cache);
  if (!pending) pending = (rescan || diskTried ? scan() : fromDiskOrScan()).finally(() => (pending = null));
  return pending;
}

/** Full scan. With `known` (the previous index), unchanged files keep their length instead of being opened again. */
async function scan(known?: Map<string, LibraryItem>): Promise<LibraryPayload> {
  const started = Date.now();
  const roots = loadConfig();
  const items: LibraryItem[] = [];
  const rootInfo: LibraryRoot[] = [];
  const nextPaths = new Map<string, string>();

  for (const root of roots) {
    rootPaths.set(root.id, root.path);
    const exists = existsSync(root.path);
    rootInfo.push({ id: root.id, label: root.label, path: root.path, exists });
    if (exists) items.push(...(await scanRoot(root, nextPaths, known)));
  }

  paths.clear();
  for (const [k, v] of nextPaths) paths.set(k, v);
  cache = { roots: rootInfo, items, scannedAt: Date.now(), scanMs: Date.now() - started };
  startWatchers(roots);
  saveIndex();
  return cache;
}

/* ---------- watching: new downloads (e.g. from Splice) show up without a rescan ---------- */

const watchers = new Map<string, FSWatcher>();
const dirtyRoots = new Set<string>();
let dirtyTimer: ReturnType<typeof setTimeout> | undefined;
let changeListener: ((summary: { added: number; removed: number; roots: string[] }) => void) | null = null;

/** Called after watched folders changed and the index was updated. */
export function onLibraryChange(cb: typeof changeListener) {
  changeListener = cb;
}

function startWatchers(roots: RootConfig[]) {
  for (const w of watchers.values()) w.close();
  watchers.clear();
  for (const root of roots) {
    if (!existsSync(root.path)) continue;
    try {
      const w = watch(root.path, { recursive: true }, (_event, file) => {
        const ext = path.extname(String(file ?? '')).toLowerCase();
        // audio/preset files and folders; ignore Live's .asd analysis files and other noise
        if (ext && !EXT[ext]) return;
        dirtyRoots.add(root.id);
        clearTimeout(dirtyTimer);
        dirtyTimer = setTimeout(flushDirtyRoots, 1500); // downloads arrive in bursts
      });
      w.on('error', () => watchers.delete(root.id));
      watchers.set(root.id, w);
    } catch {
      /* folder can't be watched: a manual rescan still works */
    }
  }
}

async function flushDirtyRoots() {
  if (!cache) return;
  const ids = [...dirtyRoots];
  dirtyRoots.clear();
  const roots = loadConfig().filter((r) => ids.includes(r.id) && existsSync(r.path));
  const before = cache.items.filter((it) => ids.includes(it.root));
  const fresh: LibraryItem[] = [];
  const known = new Map(before.map((it) => [it.id, it]));
  for (const root of roots) fresh.push(...(await scanRoot(root, paths, known)));
  const freshIds = new Set(fresh.map((it) => it.id));
  const beforeIds = new Set(before.map((it) => it.id));
  for (const it of before) if (!freshIds.has(it.id)) paths.delete(it.id);
  cache = { ...cache, items: [...cache.items.filter((it) => !ids.includes(it.root)), ...fresh], scannedAt: Date.now() };
  const added = fresh.filter((it) => !beforeIds.has(it.id)).length;
  const removed = before.filter((it) => !freshIds.has(it.id)).length;
  saveIndex();
  if (added || removed) changeListener?.({ added, removed, roots: ids });
}

/** Walk one library folder and index its files (fills `pathMap` with id → absolute path). */
async function scanRoot(root: RootConfig, pathMap: Map<string, string>, known?: Map<string, LibraryItem>): Promise<LibraryItem[]> {
  const items: LibraryItem[] = [];
  const nextPaths = pathMap;
  {
    const files: string[] = [];
    await walk(root.path, files, root.only);

    // Small batches: the same process serves the page, and its requests must not wait behind the whole disk.
    for (let i = 0; i < files.length; i += 64) {
      const chunk = files.slice(i, i + 64);
      const ids = chunk.map(idForPath);
      const stats = await Promise.all(chunk.map((f) => fs.stat(f).catch(() => null)));
      const durations = await Promise.all(
        chunk.map((f, j) => {
          const st = stats[j];
          if (!st) return null;
          const old = known?.get(ids[j]);
          // Same size and date as last time: the header is the same, no need to open the file.
          if (old && old.size === st.size && old.mtime === Math.round(st.mtimeMs)) return old.duration;
          return headerDuration(f, st.size);
        }),
      );
      chunk.forEach((abs, j) => {
        const st = stats[j];
        if (!st) return;
        const extRaw = path.extname(abs);
        const info = EXT[extRaw.toLowerCase()];
        const relDir = path.dirname(path.relative(root.path, abs)).split(path.sep).join('/');
        const dir = relDir === '.' ? '' : relDir;
        const name = path.basename(abs, extRaw);
        const id = ids[j];
        nextPaths.set(id, abs);
        items.push({
          id,
          name,
          ext: extRaw.slice(1).toLowerCase(),
          type: info.type,
          format: info.format,
          root: root.id,
          dir,
          size: st.size,
          mtime: Math.round(st.mtimeMs),
          duration: durations[j],
          ...classify(name, dir, info.type, root.id),
        });
      });
    }
  }
  return items;
}

/** Length in seconds from the first 8 KB of a WAV or AIFF file, without decoding audio. */
async function headerDuration(abs: string, size: number): Promise<number | null> {
  const ext = path.extname(abs).toLowerCase();
  if (ext !== '.wav' && ext !== '.aif' && ext !== '.aiff') return null;
  let fh: FileHandle | undefined;
  try {
    fh = await fs.open(abs, 'r');
    const buf = Buffer.alloc(Math.min(8192, size));
    await fh.read(buf, 0, buf.length, 0);
    const d = ext === '.wav' ? wavDuration(buf, size) : aiffDuration(buf);
    return d != null && isFinite(d) && d > 0 ? Math.round(d * 1000) / 1000 : null;
  } catch {
    return null;
  } finally {
    await fh?.close();
  }
}

function wavDuration(b: Buffer, size: number): number | null {
  const riff = b.toString('ascii', 0, 4);
  if (b.length < 12 || (riff !== 'RIFF' && riff !== 'RF64') || b.toString('ascii', 8, 12) !== 'WAVE') return null;
  let off = 12;
  let byteRate = 0;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4);
    const len = b.readUInt32LE(off + 4);
    if (id === 'fmt ' && off + 20 <= b.length) byteRate = b.readUInt32LE(off + 16);
    else if (id === 'data') {
      if (!byteRate) return null;
      const avail = size - off - 8;
      return (len === 0 || len === 0xffffffff ? avail : Math.min(len, avail)) / byteRate;
    }
    off += 8 + len + (len & 1);
  }
  return byteRate ? (size - off) / byteRate : null;
}

function aiffDuration(b: Buffer): number | null {
  if (b.length < 12 || b.toString('ascii', 0, 4) !== 'FORM') return null;
  let off = 12;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4);
    const len = b.readUInt32BE(off + 4);
    if (id === 'COMM' && off + 26 <= b.length) {
      const frames = b.readUInt32BE(off + 10);
      const o = off + 16; // 80-bit extended float sample rate
      const exp = ((b[o] & 0x7f) << 8) | b[o + 1];
      const mant = b.readUInt32BE(o + 2) * 2 ** 32 + b.readUInt32BE(o + 6);
      const rate = mant * 2 ** (exp - 16383 - 63);
      return rate > 0 ? frames / rate : null;
    }
    off += 8 + len + (len & 1);
  }
  return null;
}

async function walk(dir: string, out: string[], only?: string[]): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  const subdirs: string[] = [];
  for (const e of entries) {
    if (e.name.startsWith('.')) continue; // includes macOS "._" junk files
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name.toLowerCase())) subdirs.push(full);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (!EXT[ext]) continue;
      if (only && !only.includes(ext)) continue;
      out.push(full);
    }
  }
  await Promise.all(subdirs.map((d) => walk(d, out, only)));
}
