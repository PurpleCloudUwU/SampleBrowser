// Desktop shell: a narrow window next to Ableton that can hand real files to other apps (drag & drop).
const { app, BrowserWindow, ipcMain, nativeImage, screen, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { spawn } = require('node:child_process');
const dgram = require('node:dgram');

const { pathToFileURL } = require('node:url');

/** Where this app's code is: the project folder (development) or resources/app (built app). */
const APP_DIR = path.join(__dirname, '..');
/**
 * The built app (release\Sample Browser\Sample Browser.exe, see scripts/build-app.mjs) serves the
 * finished page without Vite; `npm run app` runs the project with Vite and live updates.
 */
const BUILT = app.isPackaged;

/**
 * The folder with data/ and library.config.json. Built from the project: the project folder (written into
 * project.json by the build), so data, the Python helper and the Live script stay where they are.
 * A standalone copy (e.g. the GitHub release) keeps its data in %APPDATA%\sample-browser instead.
 */
function projectRoot() {
  if (!BUILT) return APP_DIR;
  const candidates = [path.resolve(APP_DIR, '..', '..', '..', '..')]; // <project>\release\Sample Browser\resources\app
  try {
    candidates.unshift(JSON.parse(fs.readFileSync(path.join(APP_DIR, 'project.json'), 'utf8')).root);
  } catch {
    /* no project.json: standalone copy */
  }
  const isProject = (dir) => dir && fs.existsSync(path.join(dir, 'library.config.json')) && fs.existsSync(path.join(dir, 'vite.config.ts'));
  const project = candidates.find(isProject);
  if (project) return project;

  const dir = app.getPath('userData');
  try {
    fs.mkdirSync(dir, { recursive: true });
    const config = path.join(dir, 'library.config.json');
    if (!fs.existsSync(config)) fs.copyFileSync(path.join(APP_DIR, 'library.config.json'), config); // default folders, editable
  } catch {
    /* the library shows the error */
  }
  return dir;
}

const ROOT = projectRoot();
// The desktop app runs its own server (5174), so it never depends on a browser preview (5173).
const PORT = Number(process.env.SB_PORT) || 5174;
const BASE = `http://127.0.0.1:${PORT}`;
const ICON = [path.join(ROOT, 'build', 'icon.ico'), path.join(APP_DIR, 'icon.ico')].find((f) => fs.existsSync(f));

process.chdir(ROOT); // the scanner reads library.config.json from the working directory

/* ---------- log file: started from a shortcut there is no terminal ---------- */

const LOG_FILE = path.join(ROOT, 'data', 'app.log');
try {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 512 * 1024) fs.renameSync(LOG_FILE, LOG_FILE + '.old');
} catch {
  /* logging is best effort */
}
for (const level of ['log', 'error']) {
  const original = console[level].bind(console);
  console[level] = (...args) => {
    original(...args);
    const line = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.stack || a.message : JSON.stringify(a))).join(' ');
    fs.appendFile(LOG_FILE, `${new Date().toLocaleString('sv-SE')} ${line}\n`, () => {}); // local time, 2026-11-28 16:13:33
  };
}
console.log(`--- Sample Browser starting (${BUILT ? `built app ${app.getVersion()}` : `development: ${process.argv.slice(1).join(' ')}`}) ---`);

/** Milliseconds since the process started, for the [startup] lines. */
const sinceStart = () => Math.round(process.uptime() * 1000);

app.setAppUserModelId('SampleBrowser');

let pageServer = null; // Vite (development) or the built app's server; both have close()
let win = null;
const pathCache = new Map();

function getJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(3000, () => req.destroy(new Error('timeout')));
  });
}

async function serverIsUp() {
  try {
    await getJson(`${BASE}/api/images`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Start the page server inside this process on the app's own port (reused only if this app already runs it):
 * the built app serves the finished page, development runs Vite with live updates.
 */
async function ensureServer() {
  if (await serverIsUp()) return;
  let httpServer;
  if (BUILT) {
    const { startServer } = await import(pathToFileURL(path.join(APP_DIR, 'server', 'standalone.mjs')).href);
    httpServer = await startServer({ port: PORT, host: '127.0.0.1', webRoot: path.join(APP_DIR, 'dist') });
    pageServer = {
      close: () =>
        new Promise((r) => {
          httpServer.close(() => r());
          httpServer.closeAllConnections(); // the live-event stream would keep it open
        }),
    };
  } else {
    const { createServer } = await import('vite');
    pageServer = await createServer({
      root: ROOT,
      configFile: path.join(ROOT, 'vite.config.ts'),
      cacheDir: path.join(ROOT, 'node_modules', '.vite-app'), // separate from the browser preview's cache
      server: { port: PORT, strictPort: true, host: '127.0.0.1' },
      clearScreen: false,
    });
    await pageServer.listen();
    httpServer = pageServer.httpServer;
  }
  console.log(`[server] ${BUILT ? 'built page' : 'development server (Vite)'} on ${BASE} (+${sinceStart()} ms)`);
  // Requests that take long during the first minute show up in the log (finds slow starts).
  httpServer?.on('request', (req, res) => {
    const t = Date.now();
    const url = String(req.url).slice(0, 80); // now: routes rewrite req.url later
    if (url.startsWith('/api/events')) return; // stays open on purpose
    res.on('close', () => {
      const ms = Date.now() - t;
      if (ms > 400 && sinceStart() < 90_000) console.log(`[startup] slow request ${ms} ms ${url}`);
    });
  });
}

/* ---------- window bounds ---------- */

const boundsFile = () => path.join(app.getPath('userData'), 'window.json');

function loadWindowState() {
  try {
    return JSON.parse(fs.readFileSync(boundsFile(), 'utf8'));
  } catch {
    return {};
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
}

function writeWindowStateNow() {
  if (!win || win.isDestroyed()) return;
  writeJson(boundsFile(), { ...win.getNormalBounds(), alwaysOnTop: win.isAlwaysOnTop() });
}

let saveTimer = null;
function saveWindowState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeWindowStateNow, 400);
}

function visibleOnSomeDisplay(b) {
  return screen.getAllDisplays().some(({ workArea: w }) => b.x < w.x + w.width && b.x + b.width > w.x && b.y < w.y + w.height && b.y + b.height > w.y);
}

/* ---------- dock position ---------- */

const dockFile = () => path.join(app.getPath('userData'), 'dock.json');

/** Left edge of the main monitor, full height. */
function leftEdgeBounds(width) {
  const wa = screen.getPrimaryDisplay().workArea;
  const w = Math.min(Math.max(width || 500, 360), Math.floor(wa.width / 2));
  return { x: wa.x, y: wa.y, width: w, height: wa.height };
}

/** Where the dock button puts the window, and where it opens: the saved spot, else the left edge. */
function dockBounds() {
  const d = readJson(dockFile());
  if (d && d.width && d.height && visibleOnSomeDisplay(d)) return { x: d.x, y: d.y, width: d.width, height: d.height };
  const width = win && !win.isDestroyed() ? win.getNormalBounds().width : (loadWindowState().width ?? 500);
  return leftEdgeBounds(width);
}

/** First start with dock support: the spot the window was last left in becomes the dock position. */
function seedDockOnce() {
  if (fs.existsSync(dockFile())) return;
  const last = loadWindowState();
  if (last.width && last.height && visibleOnSomeDisplay(last)) {
    writeJson(dockFile(), { x: last.x, y: last.y, width: last.width, height: last.height });
    console.log(`[dock] saved position ${last.width}x${last.height} at ${last.x},${last.y}`);
  }
}

function createWindow() {
  const saved = loadWindowState();
  const bounds = dockBounds();

  win = new BrowserWindow({
    ...bounds,
    minWidth: 360,
    minHeight: 480,
    title: 'Sample Browser',
    icon: ICON, // undefined: the exe's own icon
    backgroundColor: '#0b0a10',
    autoHideMenuBar: true,
    // No Windows title bar: the app draws its own (top bar + window buttons). Resize borders stay.
    frame: false,
    alwaysOnTop: !!saved.alwaysOnTop,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      webviewTag: true, // the Splice panel embeds splice.com (locked down in will-attach-webview)
    },
  });

  // Show warnings and errors from the page in this terminal, so problems are visible without DevTools.
  win.webContents.on('console-message', (e, ...legacy) => {
    const level = e.level ?? legacy[0];
    const message = e.message ?? legacy[1];
    // The dev server needs eval for hot reload; Electron's CSP warning is about that and only buries the drag log.
    if (String(message).includes('Electron Security Warning')) return;
    if (level === 'warning' || level === 'error' || level === 2 || level === 3) console.log(`[window ${level}] ${String(message).slice(0, 500)}`);
  });
  win.webContents.on('preload-error', (_e, file, err) => console.error(`[preload] ${file}: ${err}`));

  win.on('move', saveWindowState);
  win.on('resize', saveWindowState);
  win.on('close', writeWindowStateNow); // immediately: the window is gone before a timer would fire
  win.on('maximize', () => win.webContents.send('win:maximized', true));
  win.on('unmaximize', () => win.webContents.send('win:maximized', false));

  // Keep the app inside the window: no navigating away when something is dropped on it.
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(BASE)) e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !url.startsWith(BASE)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // The only embedded page allowed is Splice, with no access to Node or our bridge.
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    if (!/^https:\/\/([a-z0-9-]+\.)*splice\.com\//i.test(params.src || '')) return e.preventDefault();
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    params.partition = SPLICE_PARTITION;
  });

  win.webContents.once('did-finish-load', () => console.log(`[startup] page loaded (+${sinceStart()} ms)`));
  win.loadURL(BASE);
}

/* ---------- native drag ---------- */

async function resolvePaths(ids) {
  const missing = ids.filter((id) => !pathCache.has(id));
  if (missing.length) {
    const paths = await getJson(`${BASE}/api/paths?ids=${missing.join(',')}`);
    missing.forEach((id, i) => paths[i] && pathCache.set(id, paths[i]));
  }
  return ids.map((id) => pathCache.get(id)).filter(Boolean);
}

function fallbackIcon() {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) buf.set([0xff, 0x8c, 0xb1, 0xff], i * 4); // BGRA violet
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

ipcMain.on('prefetch-paths', (_e, ids) => {
  if (Array.isArray(ids)) resolvePaths(ids.slice(0, 200)).catch(() => {});
});

ipcMain.on('log', (_e, msg) => {
  const text = String(msg).slice(0, 300);
  console.log(text.startsWith('[startup]') ? `${text} (+${sinceStart()} ms)` : `[window] ${text}`);
});

ipcMain.on('start-drag', async (event, ids, iconDataUrl) => {
  const t0 = Date.now();
  try {
    if (!Array.isArray(ids) || !ids.length) return console.log('[drag] called without files');
    const cached = ids.every((id) => pathCache.has(id));
    const files = await resolvePaths(ids.slice(0, 200));
    if (!files.length) return console.log(`[drag] no paths found for ${ids.length} id(s)`);
    let icon = typeof iconDataUrl === 'string' ? nativeImage.createFromDataURL(iconDataUrl) : null;
    if (!icon || icon.isEmpty()) icon = fallbackIcon();
    const ready = Date.now();
    // On Windows startDrag returns only when the file is dropped (or the drag is cancelled).
    event.sender.startDrag({ file: files[0], files, icon });
    console.log(
      `[drag] ${files.length} file(s): ${path.basename(files[0])} · started after ${ready - t0} ms${cached ? '' : ' (paths looked up)'} · held ${((Date.now() - ready) / 1000).toFixed(1)} s`,
    );
  } catch (e) {
    console.error('[drag] failed:', e);
  }
});

/*
 * Plug-in drag: built-in devices are dragged as their own small .adv (Live accepts those).
 * Third-party plug-ins: Live refuses their presets from outside, so a built-in stand-in named
 * "Loading <plug-in> xxxx" is dragged instead and the bridge swaps it for the plug-in after the drop.
 */
const toast = (text) => win && !win.isDestroyed() && win.webContents.send('app:toast', text);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let preparedDrag = null; // { id, info } fetched on mouse-down so the drag starts at once

async function prepareDrag(id) {
  if (preparedDrag && preparedDrag.id === id && fs.existsSync(preparedDrag.info.path)) return preparedDrag.info;
  const info = await getJson(`${BASE}/api/plugin-drag?id=${encodeURIComponent(id)}`);
  preparedDrag = { id, info };
  return info;
}

ipcMain.on('prefetch-plugin-file', (_e, id) => {
  if (typeof id === 'string') prepareDrag(id).catch(() => {});
});

async function swapPlaceholder(info) {
  for (let i = 0; i < 16; i++) {
    const r = await liveRequest('replace_placeholder', { placeholder: info.placeholder, ...info.plugin }, 3000);
    if (r.found) {
      console.log(`[drag] ${info.plugin.name} placed on ${r.track || 'a track'}`);
      return;
    }
    await sleep(150); // Live may still be creating the dropped device
  }
  console.log(`[drag] ${info.plugin.name}: not dropped into Live (or dropped elsewhere)`);
}

ipcMain.on('start-plugin-drag', async (event, id, iconDataUrl) => {
  try {
    const info = await prepareDrag(String(id));
    preparedDrag = null; // a stand-in name is used once
    if (!info || !info.path) return console.log(`[drag] nothing to drag for ${id}`);
    if (!info.direct && !liveState.connected) {
      toast('Connect Live to drag plug-ins (built-in Live devices work without it)');
      return;
    }
    let icon = typeof iconDataUrl === 'string' ? nativeImage.createFromDataURL(iconDataUrl) : null;
    if (!icon || icon.isEmpty()) icon = fallbackIcon();
    event.sender.startDrag({ file: info.path, icon }); // returns after the drop
    console.log(`[drag] ${info.direct ? 'device preset' : 'stand-in for plug-in'} ${path.basename(info.path)}`);
    if (!info.direct) {
      swapPlaceholder(info).catch((e) => {
        console.log(`[drag] swap failed: ${e.message}`);
        toast(`Could not load ${info.plugin.name}: ${e.message}`);
      });
    }
  } catch (e) {
    console.error('[drag] plug-in failed:', e);
  }
});

/** Move files to the Windows Recycle Bin (plus Ableton's .asd analysis file next to each one). */
ipcMain.handle('trash-files', async (_e, ids) => {
  const trashed = [];
  const failed = [];
  if (!Array.isArray(ids)) return { trashed, failed };
  for (const id of ids.slice(0, 2000)) {
    try {
      const [file] = await resolvePaths([id]);
      if (!file) throw new Error('unknown file');
      await shell.trashItem(file);
      const asd = file + '.asd';
      if (fs.existsSync(asd)) await shell.trashItem(asd).catch(() => {});
      pathCache.delete(id);
      trashed.push(id);
    } catch (e) {
      failed.push({ id, error: String(e && e.message ? e.message : e) });
    }
  }
  console.log(`[trash] moved ${trashed.length} file(s) to the Recycle Bin${failed.length ? `, ${failed.length} failed` : ''}`);
  return { trashed, failed };
});

/* ---------- custom title bar buttons ---------- */

ipcMain.on('win:minimize', () => win && win.minimize());
ipcMain.on('win:toggle-maximize', () => {
  if (!win) return;
  if (win.isMaximized()) win.unmaximize();
  else win.maximize();
});
ipcMain.on('win:close', () => win && win.close());
function moveTo(bounds) {
  if (!win) return;
  if (win.isFullScreen()) win.setFullScreen(false);
  if (win.isMaximized()) win.unmaximize();
  if (win.isMinimized()) win.restore();
  win.setBounds(bounds);
  win.focus();
}

ipcMain.on('win:dock-left', () => moveTo(dockBounds()));

/** Remember where the window is right now as the dock position. */
ipcMain.handle('win:set-dock', () => {
  if (!win) return null;
  const b = win.getNormalBounds();
  writeJson(dockFile(), b);
  console.log(`[dock] saved position ${b.width}x${b.height} at ${b.x},${b.y}`);
  return b;
});

/** Back to the default: left edge of the main monitor, full height. */
ipcMain.handle('win:reset-dock', () => {
  fs.rmSync(dockFile(), { force: true });
  const b = dockBounds();
  moveTo(b);
  return b;
});
ipcMain.handle('win:is-maximized', () => !!(win && win.isMaximized()));

ipcMain.on('always-on-top', (_e, on) => {
  if (!win) return;
  win.setAlwaysOnTop(!!on);
  saveWindowState();
});

/* ---------- VST3 plugin helper (e.g. MiniMeters Audio-Server) ---------- */

// The page taps its preview audio and sends raw float32 stereo chunks here; a small Python
// process (audio-host/host.py, using pedalboard) runs them through the plugin.
let host = null;
let hostState = { state: 'stopped', detail: '' };

function setHostState(state, detail = '') {
  hostState = { state, detail };
  if (win && !win.isDestroyed()) win.webContents.send('vst:status', hostState);
  console.log(`[vst] ${state}${detail ? `: ${detail}` : ''}`);
}

function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return null;
}

function stopHost() {
  if (!host) return;
  const { proc } = host;
  host = null;
  try {
    proc.stdin.end();
  } catch {
    /* already closed */
  }
  setTimeout(() => {
    if (proc.exitCode === null) proc.kill();
  }, 800);
}

function startHost(pluginPath, sampleRate) {
  stopHost();
  const python = path.join(ROOT, '.venv', 'Scripts', 'python.exe');
  if (!fs.existsSync(python)) return setHostState('error', 'Plugin helper not installed – run: npm run setup:vst');
  if (!fs.existsSync(pluginPath)) return setHostState('error', `Plugin not found: ${pluginPath}`);

  const proc = spawn(python, ['-I', path.join(ROOT, 'audio-host', 'host.py'), pluginPath, String(sampleRate)], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const me = { proc, ready: false, dropped: 0 };
  host = me;
  setHostState('starting', path.basename(pluginPath, '.vst3'));

  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    for (const line of chunk.split(/\r?\n/)) {
      if (line.startsWith('READY')) {
        me.ready = true;
        if (host === me) setHostState('running', line.slice(6).trim());
      }
    }
  });
  let lastError = '';
  proc.stderr.setEncoding('utf8');
  proc.stderr.on('data', (d) => {
    lastError = String(d).trim().split(/\r?\n/).pop() || lastError;
    console.error(`[vst-host] ${String(d).trim()}`);
  });
  proc.stdin.on('error', () => {});
  proc.on('error', (e) => host === me && setHostState('error', String(e.message || e)));
  proc.on('exit', (code) => {
    if (host !== me) return;
    host = null;
    setHostState(code === 0 ? 'stopped' : 'error', code === 0 ? '' : lastError || `helper exited (${code})`);
  });
}

ipcMain.on('vst:start', (_e, pluginPath, sampleRate) => startHost(String(pluginPath), Number(sampleRate) || 48000));
ipcMain.on('vst:stop', () => {
  stopHost();
  setHostState('stopped');
});
ipcMain.handle('vst:status', () => hostState);
ipcMain.on('vst:audio', (_e, data) => {
  if (!host || !host.ready || !host.proc.stdin.writable) return;
  // If the helper falls behind, drop audio instead of building up delay.
  if (host.proc.stdin.writableLength > 64 * 1024) {
    host.dropped++;
    return;
  }
  const buf = toBuffer(data);
  if (buf && buf.length === 1024 * 2 * 4) host.proc.stdin.write(buf);
});

/* ---------- Ableton Live bridge (Remote Script "SampleBrowser" on UDP 9005) ---------- */

const LIVE_PORT = 9005;
const liveSock = dgram.createSocket('udp4');
const livePending = new Map();
let liveSeq = 0;
let liveState = { connected: false };
let liveMisses = 0;
let livePolling = false;

liveSock.on('message', (buf) => {
  let msg;
  try {
    msg = JSON.parse(buf.toString('utf8'));
  } catch {
    return;
  }
  const p = livePending.get(msg.id);
  if (!p) return;
  livePending.delete(msg.id);
  clearTimeout(p.timer);
  if (msg.ok) p.resolve(msg.result);
  else p.reject(new Error(msg.error || 'Live reported an error'));
});
liveSock.on('error', (e) => console.error(`[live] socket: ${e.message}`));
liveSock.bind(0, '127.0.0.1');

function liveRequest(op, params = {}, timeout = 1500) {
  return new Promise((resolve, reject) => {
    const id = ++liveSeq;
    const timer = setTimeout(() => {
      livePending.delete(id);
      reject(new Error('Ableton did not answer – is the SampleBrowser control surface selected in Live?'));
    }, timeout);
    livePending.set(id, { resolve, reject, timer });
    liveSock.send(JSON.stringify({ id, op, ...params }), LIVE_PORT, '127.0.0.1', (err) => {
      if (!err) return;
      clearTimeout(timer);
      livePending.delete(id);
      reject(err);
    });
  });
}

/** logic.py version this app expects; older ones are reloaded inside Live (no restart needed). */
const BRIDGE_LOGIC_VERSION = 4;

async function ensureBridgeLogic() {
  try {
    const hello = await liveRequest('hello', {}, 1500);
    if ((hello.logic ?? 0) < BRIDGE_LOGIC_VERSION) {
      const r = await liveRequest('reload', {}, 3000);
      console.log(`[live] bridge logic updated ${hello.logic} → ${r.version}`);
    }
  } catch (e) {
    console.log(`[live] could not check bridge version: ${e.message}`);
  }
}

function pushLive(next) {
  if (JSON.stringify(next) === JSON.stringify(liveState)) return;
  if (next.connected !== liveState.connected) console.log(`[live] ${next.connected ? 'connected' : 'disconnected'}`);
  if (next.connected && !liveState.connected) ensureBridgeLogic();
  liveState = next;
  if (win && !win.isDestroyed()) win.webContents.send('live:state', liveState);
}

/** Tempo, key and playing state, twice a second. Two missed answers in a row = disconnected. */
async function pollLive() {
  if (livePolling) return;
  livePolling = true;
  try {
    const s = await liveRequest('state', {}, 800);
    liveMisses = 0;
    pushLive({ connected: true, ...s });
  } catch {
    if (++liveMisses >= 2) pushLive({ connected: false });
  } finally {
    livePolling = false;
  }
}

ipcMain.handle('live:state', () => liveState);
ipcMain.handle('live:reload', () => liveRequest('reload', {}, 3000));
ipcMain.handle('live:probe', () => liveRequest('probe', {}, 3000));

/** Other bridge commands from the page (only these). */
const LIVE_OPS = new Set(['load_plugin', 'list_devices', 'hello', 'state']);
ipcMain.handle('live:call', async (_e, op, params) => {
  if (!LIVE_OPS.has(op)) throw new Error(`not allowed: ${op}`);
  const result = await liveRequest(op, params && typeof params === 'object' ? params : {}, 8000);
  if (op === 'load_plugin') console.log(`[live] plug-in ${params.name} → ${result.track}`);
  return result;
});

/** Each file goes onto its own new MIDI track with a Simpler. */
ipcMain.handle('live:load', async (_e, ids) => {
  const results = [];
  for (const id of (Array.isArray(ids) ? ids : []).slice(0, 32)) {
    try {
      const [file] = await resolvePaths([id]);
      if (!file) throw new Error('unknown file');
      results.push({ id, ok: true, ...(await liveRequest('load_sample', { path: file }, 6000)) });
      console.log(`[live] loaded ${path.basename(file)}`);
    } catch (e) {
      results.push({ id, ok: false, error: e.message });
      console.log(`[live] load failed: ${e.message}`);
    }
  }
  return results;
});

/* ---------- Splice panel: splice.com in a webview, downloads go into the library ---------- */

const SPLICE_PARTITION = 'persist:splice'; // keeps the Splice login between starts
const SPLICE_DOWNLOADS = path.join(app.getPath('documents'), 'Splice', 'Web Downloads'); // inside the watched "Splice App" folder

function setupSplicePanel() {
  const ses = session.fromPartition(SPLICE_PARTITION);
  // The embedded page gets Electron's normal, honest user agent. (No disguising as Chrome: that
  // breaks "verify you are human" checks. If a check fails here, Splice in the regular browser works,
  // and its downloads are picked up from the Downloads folder.)

  ses.on('will-download', (_e, item) => {
    fs.mkdirSync(SPLICE_DOWNLOADS, { recursive: true });
    const file = path.join(SPLICE_DOWNLOADS, item.getFilename().replace(/[<>:"/\\|?*]/g, '_'));
    item.setSavePath(file);
    item.once('done', (_ev, state) => {
      if (state === 'completed') {
        console.log(`[splice] downloaded ${path.basename(file)}`);
        toast(`Downloaded ${path.basename(file)} – it's in your library`);
      } else {
        toast(`Download ${state}: ${path.basename(file)}`);
      }
    });
  });

  // Sign-in pop-ups (e.g. Google) stay in the app and share the Splice login; other links open in the browser.
  app.on('web-contents-created', (_e, contents) => {
    if (contents.getType() !== 'webview') return;
    contents.on('did-finish-load', () => console.log(`[splice] loaded ${contents.getURL().slice(0, 80)}`));
    contents.on('did-fail-load', (_ev, code, desc, url) => code !== -3 && console.log(`[splice] failed ${code} ${desc} ${url.slice(0, 80)}`));
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\/([a-z0-9-]+\.)*(splice\.com|google\.com|apple\.com|facebook\.com|auth0\.com)\//i.test(url)) {
        return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 720, parent: win, autoHideMenuBar: true, webPreferences: { partition: SPLICE_PARTITION } } };
      }
      shell.openExternal(url);
      return { action: 'deny' };
    });
  });
}

/*
 * Splice in the regular browser: files downloaded from splice.com are moved from the Downloads
 * folder into the library (Splice App / Web Downloads). Only files whose Windows origin marker
 * (Zone.Identifier: HostUrl / ReferrerUrl) points to Splice are touched; everything else stays put.
 */
const AUDIO_FILE = /\.(wav|aif|aiff|mp3|flac|ogg|mid|midi)$/i;

function fromSplice(file) {
  try {
    const zone = fs.readFileSync(`${file}:Zone.Identifier`, 'utf8');
    return /^(HostUrl|ReferrerUrl)=https?:\/\/([^/\r\n]*\.)?splice[^/\r\n]*\//im.test(zone);
  } catch {
    return false; // no marker: not ours to move
  }
}

function importSpliceDownload(file, lastSize = -1) {
  if (!fs.existsSync(file) || !fromSplice(file)) return;
  const size = fs.statSync(file).size;
  if (size !== lastSize || size === 0) {
    setTimeout(() => importSpliceDownload(file, size), 800); // still being written
    return;
  }
  fs.mkdirSync(SPLICE_DOWNLOADS, { recursive: true });
  const { name, ext } = path.parse(file);
  let dest = path.join(SPLICE_DOWNLOADS, name + ext);
  for (let i = 2; fs.existsSync(dest); i++) dest = path.join(SPLICE_DOWNLOADS, `${name} (${i})${ext}`);
  try {
    fs.renameSync(file, dest);
  } catch {
    fs.copyFileSync(file, dest);
    fs.unlinkSync(file);
  }
  console.log(`[splice] picked up ${path.basename(dest)} from Downloads`);
}

function watchBrowserDownloads() {
  const dir = app.getPath('downloads');
  if (!fs.existsSync(dir)) return;
  const timers = new Map();
  try {
    fs.watch(dir, (_event, name) => {
      if (!name || !AUDIO_FILE.test(name)) return; // .crdownload / .tmp are ignored until renamed
      const file = path.join(dir, name);
      clearTimeout(timers.get(file));
      timers.set(file, setTimeout(() => importSpliceDownload(file), 1200));
    });
    console.log(`[splice] watching ${dir} for Splice downloads`);
  } catch (e) {
    console.log(`[splice] cannot watch Downloads: ${e.message}`);
  }
}

/* ---------- lifecycle ---------- */

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    console.log(`[startup] electron ready (+${sinceStart()} ms)`);
    try {
      await ensureServer();
    } catch (e) {
      console.error('Could not start the dev server:', e);
      app.quit();
      return;
    }
    seedDockOnce();
    setupSplicePanel();
    watchBrowserDownloads();
    createWindow();
    setInterval(pollLive, 500);
  });

  app.on('window-all-closed', async () => {
    stopHost();
    if (pageServer) await pageServer.close();
    app.quit();
  });
  app.on('before-quit', stopHost);
}
