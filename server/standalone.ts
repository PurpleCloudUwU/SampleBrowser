/**
 * Server for the built desktop app: the finished page (dist/) plus the library API, without Vite.
 * Bundled into resources/app/server/standalone.mjs by scripts/build-app.mjs.
 */
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { registerRoutes, type Handler } from './routes';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.map': 'application/json',
};

export interface StartOptions {
  port: number;
  host: string;
  /** folder with the built page (index.html, assets/) */
  webRoot: string;
}

async function serveStatic(webRoot: string, pathname: string, res: http.ServerResponse) {
  const rel = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.resolve(webRoot, rel);
  if (path.relative(webRoot, file).startsWith('..')) {
    res.statusCode = 403;
    return void res.end('forbidden');
  }
  const st = await stat(file).catch(() => null);
  if (!st || !st.isFile()) {
    res.statusCode = 404;
    return void res.end('not found');
  }
  res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
  res.setHeader('Content-Length', st.size);
  // Hashed bundle files never change; index.html must always be fresh after a rebuild.
  res.setHeader('Cache-Control', rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

export function startServer({ port, host, webRoot }: StartOptions): Promise<http.Server> {
  const routes = new Map<string, Handler>();
  registerRoutes((route, handler) => routes.set(route, handler));
  // Only our own origin: blocks pages that point a made-up domain at 127.0.0.1 (DNS rebinding).
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

  const server = http.createServer((req, res) => {
    if (!hosts.has(String(req.headers.host))) {
      res.statusCode = 403;
      return void res.end('wrong host');
    }
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    const route = routes.get(pathname);
    if (route) return void route(req, res);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      return void res.end('not allowed');
    }
    serveStatic(webRoot, pathname, res).catch(() => {
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}
