import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { libraryApi } from './server/api';

export default defineConfig({
  plugins: [react(), libraryApi()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // user data, the desktop shell and the Python parts are not part of the page bundle
    // (.venv alone has thousands of files the watcher would otherwise read at every start)
    watch: { ignored: ['**/data/**', '**/electron/**', '**/.venv/**', '**/audio-host/**', '**/ableton/**', '**/release/**'] },
    // Prepare the page's modules as soon as the server is up, while the window is still opening.
    warmup: { clientFiles: ['./src/main.tsx'] },
  },
  // Only the real page: the built app in release\ has its own index.html that must not be crawled.
  optimizeDeps: { entries: ['index.html'] },
});
