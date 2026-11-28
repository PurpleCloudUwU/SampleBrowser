// The only bridge between the page and the desktop shell.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  isElectron: true,
  /** Start a real OS file drag (Ableton, Explorer, plugins accept it). */
  startDrag: (ids, iconDataUrl) => ipcRenderer.send('start-drag', ids, iconDataUrl),
  /** Look up file paths ahead of a drag so it can start without delay. */
  prefetchPaths: (ids) => ipcRenderer.send('prefetch-paths', ids),
  /** Drag a plug-in / built-in device into Live (as a small .adv preset). */
  startPluginDrag: (id, iconDataUrl) => ipcRenderer.send('start-plugin-drag', id, iconDataUrl),
  prefetchPluginFile: (id) => ipcRenderer.send('prefetch-plugin-file', id),
  /** Absolute path of a File from a drop event. */
  pathForFile: (file) => (webUtils ? webUtils.getPathForFile(file) : ''),
  setAlwaysOnTop: (on) => ipcRenderer.send('always-on-top', on),
  /** Move files to the Recycle Bin. Resolves to { trashed: ids, failed: [{ id, error }] }. */
  trash: (ids) => ipcRenderer.invoke('trash-files', ids),
  log: (msg) => ipcRenderer.send('log', msg),
  /** Short messages from the desktop shell (e.g. after a drag into Live). */
  onToast: (cb) => {
    const handler = (_e, text) => cb(String(text));
    ipcRenderer.on('app:toast', handler);
    return () => ipcRenderer.removeListener('app:toast', handler);
  },
  /** Send the preview audio through a VST3 plugin (e.g. MiniMeters Audio-Server). */
  vst: {
    start: (pluginPath, sampleRate) => ipcRenderer.send('vst:start', pluginPath, sampleRate),
    stop: () => ipcRenderer.send('vst:stop'),
    audio: (chunk) => ipcRenderer.send('vst:audio', chunk),
    status: () => ipcRenderer.invoke('vst:status'),
    onStatus: (cb) => {
      const handler = (_e, s) => cb(s);
      ipcRenderer.on('vst:status', handler);
      return () => ipcRenderer.removeListener('vst:status', handler);
    },
  },
  /** Ableton Live, through the SampleBrowser Remote Script. */
  live: {
    state: () => ipcRenderer.invoke('live:state'),
    onState: (cb) => {
      const handler = (_e, s) => cb(s);
      ipcRenderer.on('live:state', handler);
      return () => ipcRenderer.removeListener('live:state', handler);
    },
    load: (ids) => ipcRenderer.invoke('live:load', ids),
    reload: () => ipcRenderer.invoke('live:reload'),
    probe: () => ipcRenderer.invoke('live:probe'),
    call: (op, params) => ipcRenderer.invoke('live:call', op, params),
  },
  /** Buttons of the app's own title bar. */
  window: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close'),
    dockLeft: () => ipcRenderer.send('win:dock-left'),
    setDock: () => ipcRenderer.invoke('win:set-dock'),
    resetDock: () => ipcRenderer.invoke('win:reset-dock'),
    isMaximized: () => ipcRenderer.invoke('win:is-maximized'),
    onMaximized: (cb) => {
      const handler = (_e, value) => cb(!!value);
      ipcRenderer.on('win:maximized', handler);
      return () => ipcRenderer.removeListener('win:maximized', handler);
    },
  },
});

ipcRenderer.send('log', `bridge ready (webUtils ${webUtils ? 'available' : 'missing'})`);
