// Builds the finished desktop app: release\Sample Browser\Sample Browser.exe
//
//   npm run build:app            page + server + shell into resources\app (Electron runtime copied once)
//   npm run build:app -- --fresh also copy Electron again and re-apply name and icon
//
// The app keeps using this project folder for data\, library.config.json and the Python helper.
// `npm run app` still runs the project in development mode with live updates.
import { build } from 'vite';
import { rcedit } from 'rcedit';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'Sample Browser';
const OUT = path.join(ROOT, 'release', NAME);
const EXE = path.join(OUT, `${NAME}.exe`);
const APP = path.join(OUT, 'resources', 'app');
const MARKER = path.join(OUT, 'electron-version.txt');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron');

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const pkg = readJson(path.join(ROOT, 'package.json'));
const electronVersion = readJson(path.join(ELECTRON, 'package.json')).version;
const fresh = process.argv.includes('--fresh');
const started = Date.now();
const step = (msg) => console.log(`\n> ${msg}`);

function appIsRunning() {
  try {
    return execFileSync('tasklist', ['/FI', `IMAGENAME eq ${NAME}.exe`, '/NH'], { encoding: 'utf8' }).includes(`${NAME}.exe`);
  } catch {
    return false;
  }
}
const running = appIsRunning();

/* ---------- 1. Electron runtime, renamed, with our name and icon (once per Electron version) ---------- */

const current = fs.existsSync(MARKER) ? fs.readFileSync(MARKER, 'utf8').trim() : null;
if (fresh || !fs.existsSync(EXE) || current !== electronVersion) {
  if (running) {
    console.error(`\n${NAME} is running. Close it first, then build again.`);
    process.exit(1);
  }
  step(`Copying Electron ${electronVersion}`);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.cpSync(path.join(ELECTRON, 'dist'), OUT, { recursive: true });
  fs.renameSync(path.join(OUT, 'electron.exe'), EXE);
  fs.rmSync(path.join(OUT, 'resources', 'default_app.asar'), { force: true });

  step('Setting name and icon (Task Manager, taskbar)');
  await rcedit(EXE, {
    'version-string': {
      FileDescription: NAME,
      ProductName: NAME,
      InternalFilename: NAME,
      OriginalFilename: `${NAME}.exe`,
      CompanyName: NAME,
    },
    'file-version': pkg.version,
    'product-version': pkg.version,
    icon: path.join(ROOT, 'build', 'icon.ico'),
  });
  fs.writeFileSync(MARKER, electronVersion);
}

/* ---------- 2. The app itself (resources\app) ---------- */

fs.rmSync(APP, { recursive: true, force: true });

step('Building the page');
await build({
  root: ROOT,
  configFile: path.join(ROOT, 'vite.config.ts'),
  logLevel: 'warn',
  build: { outDir: path.join(APP, 'dist'), emptyOutDir: true },
});

step('Bundling the server');
await build({
  root: ROOT,
  configFile: false,
  publicDir: false, // public\ belongs to the page, not the server
  logLevel: 'warn',
  build: {
    ssr: path.join(ROOT, 'server', 'standalone.ts'),
    outDir: path.join(APP, 'server'),
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { output: { format: 'es', entryFileNames: 'standalone.mjs' } },
  },
});

step('Adding the desktop shell');
fs.mkdirSync(path.join(APP, 'electron'), { recursive: true });
for (const f of ['main.cjs', 'preload.cjs']) fs.copyFileSync(path.join(ROOT, 'electron', f), path.join(APP, 'electron', f));
// For a standalone copy (no project folder): default library folders and the window icon.
fs.copyFileSync(path.join(ROOT, 'library.config.json'), path.join(APP, 'library.config.json'));
fs.copyFileSync(path.join(ROOT, 'build', 'icon.ico'), path.join(APP, 'icon.ico'));
// Same name as in development: same settings folder (window position, Splice login) and only one copy runs at a time.
fs.writeFileSync(
  path.join(APP, 'package.json'),
  JSON.stringify({ name: pkg.name, version: pkg.version, private: true, main: 'electron/main.cjs' }, null, 2),
);
fs.writeFileSync(path.join(APP, 'project.json'), JSON.stringify({ root: ROOT }, null, 2));

console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)} s: ${EXE}`);
if (running) console.log(`${NAME} is running: restart it to use the new version.`);
