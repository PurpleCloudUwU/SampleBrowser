import { useEffect, useState, type CSSProperties } from 'react';
import { SplicePanel } from './components/SplicePanel';
import { Loader2 } from 'lucide-react';
import { folderKey, getLibraryIndex, loadLibrary, useLibrary, type LibIndex } from './lib/library';
import { loadImages, useImages } from './lib/images';
import { engine } from './lib/audio';
import { currentOrder, inheritedFolderTags, useRows } from './lib/query';
import { editFolderTags } from './lib/menus';
import { loadIntoAbleton, pausePlayback, playItem, stopPlayback, togglePlay } from './lib/player';
import {
  getState, hydrateFromServer, isPluginView, refreshFromServer, selectItem, setState, toast, toggleFavorite, togglePluginFavorite,
  useStore,
} from './state/store';
import { desktop } from './lib/desktop';
import { TopBar } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { ViewHeader, viewLabel } from './components/ViewHeader';
import { FilterBar } from './components/FilterBar';
import { SampleList } from './components/SampleList';
import { DetailPanel } from './components/DetailPanel';
import { StatusBar } from './components/StatusBar';
import { SettingsPanel } from './components/SettingsPanel';
import { ConfirmDialog, ContextMenu, Modal, TagDialog, Toast } from './components/Overlays';
import { deleteItems } from './lib/files';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useVstBridge } from './lib/vst';
import { useLiveBridge } from './lib/live';
import { currentPluginOrder, PluginBrowser } from './components/PluginBrowser';
import { getPlugin, loadPluginIntoLive } from './lib/plugins';

function useKeyboard(index: LibIndex | null) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if ((e.ctrlKey && e.key.toLowerCase() === 'f') || (e.key === '/' && t.tagName !== 'INPUT')) {
        e.preventDefault();
        document.getElementById('search')?.focus();
        return;
      }
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') {
        if (e.key === 'Escape') t.blur();
        if (t.id === 'search' && e.key === 'Enter') t.blur();
        if (t.id === 'search' && e.key === 'ArrowDown') t.blur();
        else return;
      }
      const s = getState();
      if (s.confirm || s.modal || s.tagDialog || s.menu) return; // dialogs handle their own keys
      if (isPluginView(s.view)) {
        // Plugin list: arrows move, Enter loads into Live, F favorites.
        const order = currentPluginOrder;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!order.length) return;
          const i = s.pluginFocused ? order.indexOf(s.pluginFocused) : -1;
          setState({ pluginFocused: order[Math.min(order.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))] });
        } else if (e.key === 'Enter' && s.pluginFocused) {
          const p = getPlugin(s.pluginFocused);
          if (p) loadPluginIntoLive(p);
        } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && s.pluginFocused) {
          togglePluginFavorite(s.pluginFocused);
        }
        return;
      }
      if (!index) return;
      const item = s.focused ? index.byId.get(s.focused) : undefined;
      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowUp': {
          e.preventDefault();
          if (!currentOrder.length) return;
          const i = s.focused ? currentOrder.indexOf(s.focused) : -1;
          const next = currentOrder[Math.min(currentOrder.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
          selectItem(next, { shift: e.shiftKey }, currentOrder);
          const it = index.byId.get(next);
          if (it && (s.settings.autoplayArrows || engine.playing)) playItem(it);
          break;
        }
        case ' ':
          e.preventDefault();
          togglePlay(item);
          break;
        case 'Escape':
          stopPlayback();
          break;
        case 'ArrowLeft':
        case 'ArrowRight':
          e.preventDefault();
          setState((st) => ({ transpose: Math.max(-24, Math.min(24, st.transpose + (e.key === 'ArrowRight' ? 1 : -1))) }));
          break;
        case 'Enter':
          loadIntoAbleton(item);
          break;
        case 'Delete': {
          const ids = s.selected.length ? s.selected : s.focused ? [s.focused] : [];
          deleteItems(ids);
          break;
        }
        case 'f':
        case 'F':
          if (item && !e.ctrlKey) toggleFavorite(item.id);
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index]);
}

function Browser({ index }: { index: LibIndex }) {
  const { rows, items, tagCounts } = useRows(index);
  return (
    <>
      <ViewHeader index={index} count={items.length} />
      <FilterBar tagCounts={tagCounts} />
      <ErrorBoundary label="The list">
        <SampleList index={index} rows={rows} />
      </ErrorBoundary>
      <ErrorBoundary label="The detail panel">
        <DetailPanel index={index} />
      </ErrorBoundary>
    </>
  );
}

/** Folder the footer talks about: the open folder, else the selected sample's folder. */
function useStatusFolder(index: LibIndex | null): string | null {
  const view = useStore((s) => s.view);
  const focused = useStore((s) => s.focused);
  if (!index) return null;
  if (view.kind === 'folder') return folderKey(view.root, view.dir);
  const it = focused ? index.byId.get(focused) : undefined;
  return it ? folderKey(it.root, it.dir) : null;
}

export default function App() {
  const lib = useLibrary();
  const settings = useStore((s) => s.settings);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const view = useStore((s) => s.view);
  const crates = useStore((s) => s.crates);
  const images = useImages();

  useEffect(() => {
    // Startup timing in data/app.log (only right after the page opened, not after hot reloads).
    const t = performance.now();
    const logStartup = t < 60_000 ? desktop?.log : undefined;
    logStartup?.(`[startup] interface shown, ${Math.round(t)} ms after the page opened`);
    loadLibrary().then(() => {
      const p = getLibraryIndex()?.payload;
      logStartup?.(`[startup] library ready after ${Math.round(performance.now() - t)} ms (${p?.items.length ?? 0} files)`);
    });
    hydrateFromServer().then(() => loadImages().catch(() => {}));
    // The browser tab and the desktop window share one data file: re-read it when coming back.
    const onFocus = () => {
      refreshFromServer().catch(() => {});
      loadImages().catch(() => {});
    };
    window.addEventListener('focus', onFocus);
    // Clicking into Ableton (or any other window) pauses the preview; play / Space continues.
    const onBlur = () => {
      if (getState().settings.pauseOnBlur) pausePlayback();
    };
    const onVisibility = () => {
      if (document.hidden) onBlur();
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    // A file dropped anywhere else must not replace the app with that file.
    const guard = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files') || e.defaultPrevented) return;
      e.preventDefault();
      if (e.type === 'dragover') e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', guard);
    window.addEventListener('drop', guard);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('dragover', guard);
      window.removeEventListener('drop', guard);
    };
  }, []);
  useEffect(() => engine.setVolume(settings.volume), [settings.volume]);
  useEffect(() => desktop?.onToast?.(toast), []);
  useEffect(() => desktop?.setAlwaysOnTop(settings.alwaysOnTop), [settings.alwaysOnTop]);
  useKeyboard(lib.index);
  useVstBridge();
  useLiveBridge();

  const folderTags = useStore((s) => s.folderTags);
  const [spliceOpened, setSpliceOpened] = useState(false);
  useEffect(() => {
    if (view.kind === 'splice') setSpliceOpened(true);
  }, [view.kind]);
  const statusFolder = useStatusFolder(lib.index);
  const statusTags = lib.index && statusFolder ? inheritedFolderTags(lib.index, folderTags, statusFolder) : [];
  const statusNode = statusFolder ? lib.index?.folders.get(statusFolder) : undefined;

  const label = viewLabel(view, lib.index, crates);
  const style = {
    '--accent': settings.accent,
    '--wave': settings.waveColor ?? settings.accent,
    '--tint': settings.tint ?? '#000000',
    '--tint-amount': settings.tint ? `${Math.round(settings.tintAmount * 100)}%` : '0%',
    '--panel-alpha': settings.panelAlpha,
    '--panel-blur': `${settings.panelBlur}px`,
    '--bg-opacity': settings.bgOpacity,
    '--bg-blur': `${settings.bgBlur}px`,
    '--bg-brightness': settings.bgBrightness,
    '--bg-sat': settings.bgSaturation,
    '--bg-zoom': settings.bgZoom,
    '--bg-x': `${settings.bgPosX}%`,
    '--bg-y': `${settings.bgPosY}%`,
  } as CSSProperties;

  return (
    <div
      className="app"
      style={style}
      onContextMenu={(e) => {
        // No browser menu anywhere except in text fields.
        if (!(e.target as HTMLElement).closest('input, textarea')) e.preventDefault();
      }}
    >
      {images.bg ? <div className="app-bg" style={{ backgroundImage: `url(${images.bg})` }} /> : <div className="app-glow" />}
      <ErrorBoundary label="The top bar">
        <TopBar viewLabel={label} />
      </ErrorBoundary>
      <div className="body">
        <ErrorBoundary label="The sidebar">
          <Sidebar index={lib.index} />
        </ErrorBoundary>
        <main className="main">
          {/* Stays mounted once opened, so the Splice page keeps its place while you look at samples. */}
          {(view.kind === 'splice' || spliceOpened) && (
            <div className={'splice-host' + (view.kind === 'splice' ? '' : ' hidden')}>
              <ErrorBoundary label="The Splice panel">
                <SplicePanel index={lib.index} />
              </ErrorBoundary>
            </div>
          )}
          {isPluginView(view) ? (
            <ErrorBoundary label="The plugin browser">
              <PluginBrowser filter={view.filter} />
            </ErrorBoundary>
          ) : lib.index ? (
            <Browser index={lib.index} />
          ) : (
            <div className="loading">
              {lib.status === 'error' ? (
                <>
                  <b>Could not scan the library</b>
                  <span>{lib.error}</span>
                </>
              ) : (
                <>
                  <Loader2 size={20} className="spin" />
                  <span>Scanning your library…</span>
                </>
              )}
            </div>
          )}
        </main>
      </div>
      <ErrorBoundary label="The footer">
        <StatusBar label={label} tags={statusTags} onTagClick={statusNode ? () => editFolderTags(statusNode) : undefined} />
      </ErrorBoundary>
      {settingsOpen && <SettingsPanel />}
      <ContextMenu />
      <Modal />
      <TagDialog />
      <ConfirmDialog />
      <Toast />
    </div>
  );
}
