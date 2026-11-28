import type { Plugin } from 'vite';
import { registerRoutes } from './routes';

/** The library API inside the Vite dev server (development). The built app uses server/standalone.ts. */
export function libraryApi(): Plugin {
  return {
    name: 'library-api',
    configureServer(server) {
      registerRoutes((route, handler) => server.middlewares.use(route, handler));
    },
  };
}
