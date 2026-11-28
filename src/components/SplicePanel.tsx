import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Home, RotateCw } from 'lucide-react';
import type { LibraryItem } from '../../shared/types';
import type { LibIndex } from '../lib/library';
import { desktop, dragIcon, DRAG_TYPE } from '../lib/desktop';
import { fmtDuration } from '../lib/format';
import { playItem } from '../lib/player';
import { usePlayback } from '../lib/audio';
import { getState, selectItem, useStore } from '../state/store';
import { MiniWave } from './Waveforms';

const HOME = 'https://splice.com/sounds';

interface WebviewElement extends HTMLElement {
  canGoBack(): boolean;
  canGoForward(): boolean;
  goBack(): void;
  goForward(): void;
  reload(): void;
  loadURL(url: string): Promise<void>;
  getURL(): string;
}

/** Newest Splice downloads, ready to drag into Live. */
function RecentDownloads({ index }: { index: LibIndex }) {
  const accent = useStore((s) => s.settings.waveColor ?? s.settings.accent);
  const playing = usePlayback();
  const recent = useMemo(
    () =>
      index.items
        .filter((i) => i.root.startsWith('splice') && i.type === 'audio')
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, 6),
    [index],
  );
  if (!recent.length) return null;

  const onDragStart = (e: React.DragEvent, item: LibraryItem) => {
    if (desktop) {
      e.preventDefault();
      desktop.startDrag([item.id], dragIcon(item, 1, getState().settings.accent));
      return;
    }
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify([item.id]));
  };

  return (
    <div className="splice-recent">
      <div className="splice-recent-title">latest Splice downloads · drag into Live</div>
      {recent.map((item) => (
        <div
          key={item.id}
          className={'splice-recent-row' + (playing?.id === item.id ? ' playing' : '')}
          draggable
          onMouseDown={() => desktop?.prefetchPaths([item.id])}
          onDragStart={(e) => onDragStart(e, item)}
          onClick={() => {
            selectItem(item.id, {}, [item.id]);
            playItem(item);
          }}
          title={`${item.name} – click to hear, drag into Live`}
        >
          <MiniWave item={item} color={accent} />
          <span className="name-text">{item.name}</span>
          <span className="cell num">{fmtDuration(item.duration)}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * splice.com inside the app (desktop only): search, filter and preview with your Splice login.
 * Downloads land in Documents\Splice\Web Downloads, which the library watches.
 */
export function SplicePanel({ index }: { index: LibIndex | null }) {
  const ref = useRef<WebviewElement | null>(null);
  const [nav, setNav] = useState({ back: false, forward: false, loading: true });

  useEffect(() => {
    const wv = ref.current;
    if (!wv) return;
    const update = () => setNav({ back: wv.canGoBack(), forward: wv.canGoForward(), loading: false });
    const loading = () => setNav((n) => ({ ...n, loading: true }));
    wv.addEventListener('did-stop-loading', update);
    wv.addEventListener('did-navigate-in-page', update);
    wv.addEventListener('did-start-loading', loading);
    return () => {
      wv.removeEventListener('did-stop-loading', update);
      wv.removeEventListener('did-navigate-in-page', update);
      wv.removeEventListener('did-start-loading', loading);
    };
  }, []);

  if (!desktop) {
    return (
      <div className="splice-panel">
        <div className="empty">
          The Splice panel works in the desktop app.{' '}
          <a href={HOME} target="_blank" rel="noreferrer">Open splice.com</a>
        </div>
      </div>
    );
  }

  return (
    <div className="splice-panel">
      <div className="splice-nav">
        <button className="icon-btn" disabled={!nav.back} onClick={() => ref.current?.goBack()} aria-label="Back"><ArrowLeft size={14} /></button>
        <button className="icon-btn" disabled={!nav.forward} onClick={() => ref.current?.goForward()} aria-label="Forward"><ArrowRight size={14} /></button>
        <button className="icon-btn" onClick={() => ref.current?.loadURL(HOME)} aria-label="Splice home"><Home size={14} /></button>
        <button className="icon-btn" onClick={() => ref.current?.reload()} aria-label="Reload"><RotateCw size={13} className={nav.loading ? 'spin' : ''} /></button>
        <span className="splice-title">Splice</span>
        <span className="spacer" />
        <a className="btn" href={HOME} target="_blank" rel="noreferrer" title="Open Splice in your regular browser – downloads from there land here too">
          <ExternalLink size={13} /> in browser
        </a>
      </div>
      <div className="splice-hint">
        Stuck at “verify you are human”? Use Splice <b>in your browser</b> – samples you download there move into your library here
        automatically.
      </div>
      {createElement('webview', {
        ref,
        src: HOME,
        partition: 'persist:splice',
        allowpopups: 'true',
        className: 'splice-webview',
      })}
      {index && <RecentDownloads index={index} />}
    </div>
  );
}
