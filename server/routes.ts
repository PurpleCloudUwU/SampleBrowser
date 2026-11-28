import type { IncomingMessage, ServerResponse } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { getLibrary, filePath, folderPath, forgetItems, idsForPaths, onLibraryChange } from './scanner';
import { listPlugins, pluginPath } from './plugins';
import { devicePresetFile, placeholderPreset } from './presets';
import { DATA_DIR, deleteImage, listImages, readImage, readState, writeImage, writeState } from './storage';

const MIME: Record<string, string> = {
  '.wav': 'audio/wav',
  '.aif': 'audio/aiff',
  '.aiff': 'audio/aiff',
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
};

const param = (req: IncomingMessage, name: string) =>
  new URL(req.url ?? '/', 'http://localhost').searchParams.get(name);

async function resolveId(req: IncomingMessage): Promise<string | undefined> {
  const id = param(req, 'id') ?? '';
  if (!filePath(id)) await getLibrary(); // server restarted: rebuild the id → path map
  return filePath(id);
}

function fail(res: ServerResponse, code: number, msg: string) {
  res.statusCode = code;
  res.end(msg);
}

function json(res: ServerResponse, data: unknown) {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

function readBody(req: IncomingMessage, limit = 32 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * Anything that changes data or opens Explorer needs this header. Other websites cannot send it to
 * 127.0.0.1 without a CORS preflight, which the dev server only allows for localhost pages.
 */
const trusted = (req: IncomingMessage) => req.headers['x-sample-browser'] === '1';

export type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void> | void;

/** Live events for open windows (Server-Sent Events on /api/events): e.g. new files in watched folders. */
const eventClients = new Set<ServerResponse>();

function broadcast(event: string, data: unknown) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of eventClients) res.write(msg);
}

/**
 * The library API. Used by the Vite dev server (server/api.ts) and by the built desktop app
 * (server/standalone.ts), so both behave the same. `add` mounts one route.
 */
export function registerRoutes(add: (route: string, handler: Handler) => void) {
  // Tell open windows when watched folders changed (new Splice downloads, deleted files …).
  onLibraryChange((summary) => broadcast('library-changed', summary));

  const use = (route: string, handler: Handler) =>
    add(route, async (req, res) => {
      try {
        if (req.method !== 'GET' && req.method !== 'HEAD' && !trusted(req)) return fail(res, 403, 'missing header');
        await handler(req, res);
      } catch (e) {
        if (!res.headersSent) fail(res, 500, String(e));
      }
    });

  use('/api/events', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write('retry: 2000\n\n');
    eventClients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(ping);
      eventClients.delete(res);
    });
  });

  use('/api/library', async (req, res) => json(res, await getLibrary(param(req, 'rescan') !== null)));

  use('/api/file', async (req, res) => {
    const p = await resolveId(req);
    if (!p) return fail(res, 404, 'unknown id');
    const st = await stat(p).catch(() => null);
    if (!st) return fail(res, 404, 'file missing');
    res.setHeader('Content-Type', MIME[path.extname(p).toLowerCase()] ?? 'application/octet-stream');
    res.setHeader('Content-Length', st.size);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    createReadStream(p).on('error', () => res.destroy()).pipe(res);
  });

  use('/api/reveal-folder', async (req, res) => {
    await getLibrary();
    const p = folderPath(param(req, 'root') ?? '', param(req, 'dir') ?? '');
    if (!p) return fail(res, 404, 'unknown folder');
    spawn('explorer.exe', [`"${p}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref();
    res.end('ok');
  });

  use('/api/reveal', async (req, res) => {
    const p = await resolveId(req);
    if (!p) return fail(res, 404, 'unknown id');
    spawn('explorer.exe', [`/select,"${p}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref();
    res.end('ok');
  });

  use('/api/path', async (req, res) => {
    const p = await resolveId(req);
    if (!p) return fail(res, 404, 'unknown id');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(p);
  });

  // Absolute paths for a batch of ids (used by the desktop app to start a real file drag).
  use('/api/paths', async (req, res) => {
    const ids = (param(req, 'ids') ?? '').split(',').filter(Boolean).slice(0, 500);
    if (ids.some((id) => !filePath(id))) await getLibrary();
    json(res, ids.map((id) => filePath(id) ?? null));
  });

  // Paths → ids, for files dropped back onto the app.
  use('/api/ids', async (req, res) => {
    await getLibrary();
    const list = JSON.parse((await readBody(req, 4 * 1024 * 1024)).toString('utf8')) as string[];
    json(res, idsForPaths(Array.isArray(list) ? list.slice(0, 5000) : []));
  });

  use('/api/forget', async (req, res) => {
    if (req.method !== 'POST') return fail(res, 405, 'POST only');
    const ids = JSON.parse((await readBody(req, 1024 * 1024)).toString('utf8')) as string[];
    json(res, { removed: forgetItems(Array.isArray(ids) ? ids : []) });
  });

  use('/api/state', async (req, res) => {
    if (req.method === 'PUT') {
      await writeState((await readBody(req)).toString('utf8'));
      return void res.end('ok');
    }
    const s = await readState();
    if (s === null) {
      res.statusCode = 204;
      return void res.end();
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(s);
  });

  use('/api/images', async (_req, res) => json(res, await listImages()));

  use('/api/plugins', async (req, res) => json(res, await listPlugins(param(req, 'rescan') !== null)));

  // A draggable Live preset (.adv) holding just this plug-in / built-in device.
  use('/api/plugin-file', async (req, res) => {
    const { plugins } = await listPlugins();
    const p = plugins.find((x) => x.id === param(req, 'id'));
    if (!p) return fail(res, 404, 'unknown plug-in');
    const file = devicePresetFile(p);
    if (!file) return fail(res, 422, `cannot create a preset for ${p.name}`);
    json(res, { path: file });
  });

  /**
   * What to drag for a plug-in: built-in devices go as their own .adv; third-party plug-ins go as a
   * built-in stand-in that the Live bridge swaps for the plug-in after the drop.
   */
  use('/api/plugin-drag', async (req, res) => {
    const { plugins } = await listPlugins();
    const p = plugins.find((x) => x.id === param(req, 'id'));
    if (!p) return fail(res, 404, 'unknown plug-in');
    if (p.format === 'Live') {
      const file = devicePresetFile(p);
      return file ? json(res, { path: file, direct: true }) : fail(res, 422, `cannot create a preset for ${p.name}`);
    }
    const stand = placeholderPreset(p);
    if (!stand) return fail(res, 422, 'cannot create a stand-in device');
    json(res, { path: stand.file, direct: false, placeholder: stand.name, plugin: { name: p.name, vendor: p.vendor, format: p.format, kind: p.kind } });
  });

  use('/api/reveal-plugin', async (req, res) => {
    await listPlugins();
    const p = pluginPath(param(req, 'id') ?? '');
    if (!p) return fail(res, 404, 'unknown plug-in');
    spawn('explorer.exe', [`/select,"${p}"`], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref();
    res.end('ok');
  });

  use('/api/info', (_req, res) => json(res, { dataDir: DATA_DIR, appData: process.env.APPDATA ?? null, cwd: process.cwd() }));

  use('/api/image', async (req, res) => {
    const key = param(req, 'key') ?? '';
    if (!key || key.length > 200) return fail(res, 400, 'bad key');
    if (req.method === 'PUT') {
      await writeImage(key, await readBody(req));
      return void res.end('ok');
    }
    if (req.method === 'DELETE') {
      await deleteImage(key);
      return void res.end('ok');
    }
    const data = await readImage(key);
    if (!data) return fail(res, 404, 'no image');
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.end(data);
  });
}
