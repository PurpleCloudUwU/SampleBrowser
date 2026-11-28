import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

/**
 * User data (crates, tags, themes, images) as plain files in <project>/data, shared by the
 * browser tab and the desktop app. Easy to back up: copy the folder.
 */
export const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const IMG_DIR = path.join(DATA_DIR, 'images');

/** Where a short-lived version of v0.3 stored data; copied over once if found. */
const LEGACY_DIR = path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'SampleBrowser');

let backedUp = false;
let migrated: Promise<void> | null = null;

function migrateLegacy(): Promise<void> {
  migrated ??= (async () => {
    if (existsSync(STATE_FILE) || !existsSync(path.join(LEGACY_DIR, 'state.json'))) return;
    await fs.cp(LEGACY_DIR, DATA_DIR, { recursive: true, force: false, errorOnExist: false });
  })().catch(() => {});
  return migrated;
}

export async function readState(): Promise<string | null> {
  await migrateLegacy();
  try {
    return await fs.readFile(STATE_FILE, 'utf8');
  } catch {
    return null;
  }
}

export async function writeState(json: string): Promise<void> {
  JSON.parse(json); // refuse anything that is not valid JSON
  await fs.mkdir(DATA_DIR, { recursive: true });
  if (!backedUp) {
    // one backup per server start, so a bad write can be undone
    await fs.copyFile(STATE_FILE, STATE_FILE.replace(/\.json$/, '.backup.json')).catch(() => {});
    backedUp = true;
  }
  const tmp = STATE_FILE + '.tmp';
  await fs.writeFile(tmp, json, 'utf8');
  await fs.rename(tmp, STATE_FILE);
}

const imageFile = (key: string) => path.join(IMG_DIR, encodeURIComponent(key));

export async function listImages(): Promise<{ key: string; v: number }[]> {
  await migrateLegacy();
  try {
    const names = await fs.readdir(IMG_DIR);
    return Promise.all(
      names.map(async (n) => ({ key: decodeURIComponent(n), v: Math.round((await fs.stat(path.join(IMG_DIR, n))).mtimeMs) })),
    );
  } catch {
    return [];
  }
}

export async function readImage(key: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(imageFile(key));
  } catch {
    return null;
  }
}

export async function writeImage(key: string, data: Buffer): Promise<void> {
  await fs.mkdir(IMG_DIR, { recursive: true });
  await fs.writeFile(imageFile(key), data);
}

export async function deleteImage(key: string): Promise<void> {
  await fs.rm(imageFile(key), { force: true });
}
