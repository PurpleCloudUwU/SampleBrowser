import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRightToLine, AudioLines, ClipboardPaste, Copy, ExternalLink, ImageOff, ImagePlus, Music, Piano, RefreshCw, Star, StarOff } from 'lucide-react';
import type { PluginInfo, PluginKind } from '../../shared/plugins';
import {
  imageFrom, loadPlugins, loadPluginIntoLive, pasteScreenshotFromClipboard, revealPlugin, setPluginScreenshot, syncLiveDevices,
  usePlugins,
} from '../lib/plugins';
import { pickImage, useImages } from '../lib/images';
import { useLive } from '../lib/live';
import { desktop, pluginDragIcon } from '../lib/desktop';
import { categoryHue } from './icons';
import { getState, openMenu, setState, toast, togglePluginFavorite, useStore, type MenuItem, type PluginFilter } from '../state/store';

const KIND_ICON: Record<PluginKind, typeof Piano> = { instrument: Piano, effect: AudioLines, midi: Music };
const KIND_LABEL: Record<PluginKind, string> = { instrument: 'instrument', effect: 'audio effect', midi: 'MIDI effect' };
const FILTER_LABEL: Record<PluginFilter, string> = { all: 'plugins', instrument: 'instruments', effect: 'effects', favorites: 'favorite plugins' };

/** Ids in the order shown, for arrow keys. */
export let currentPluginOrder: string[] = [];

export const pluginViewLabel = (f: PluginFilter) => FILTER_LABEL[f];

function Thumb({ p, size }: { p: PluginInfo; size: number }) {
  const images = useImages();
  const img = images[`plugin:${p.id}`];
  const hue = categoryHue(p.vendor);
  const Icon = KIND_ICON[p.kind];
  return (
    <span
      className="plugin-thumb"
      style={{
        width: size,
        height: size,
        ...(img ? { backgroundImage: `url(${img})` } : { background: `hsl(${hue} 40% 20%)`, color: `hsl(${hue} 80% 78%)` }),
      }}
    >
      {!img && <Icon size={Math.round(size * 0.5)} strokeWidth={1.75} />}
    </span>
  );
}

function pluginMenu(p: PluginInfo, fav: boolean, hasShot: boolean): MenuItem[] {
  return [
    { label: `${p.name} · ${p.vendor}`, header: true },
    { label: 'Load into Ableton', icon: ArrowRightToLine, hint: 'Enter', onClick: () => loadPluginIntoLive(p) },
    { label: fav ? 'Remove from favorites' : 'Add to favorites', icon: fav ? StarOff : Star, hint: 'F', onClick: () => togglePluginFavorite(p.id) },
    { separator: true },
    { label: 'Paste screenshot', icon: ClipboardPaste, hint: 'Ctrl+V', onClick: () => pasteScreenshotFromClipboard(p.id) },
    { label: hasShot ? 'Replace screenshot from file…' : 'Screenshot from file…', icon: ImagePlus, onClick: async () => { const f = await pickImage(); if (f) setPluginScreenshot(p.id, f); } },
    { label: 'Remove screenshot', icon: ImageOff, disabled: !hasShot, onClick: () => setPluginScreenshot(p.id, null) },
    { separator: true },
    { label: p.path ? 'Show in Explorer' : 'Built into Live', icon: ExternalLink, disabled: !p.path, onClick: () => revealPlugin(p.id) },
    {
      label: 'Copy name',
      icon: Copy,
      onClick: () => navigator.clipboard.writeText(p.name).then(() => toast('Name copied'), () => toast('Could not copy')),
    },
  ];
}

function startDrag(e: React.DragEvent, p: PluginInfo) {
  if (!desktop?.startPluginDrag) {
    e.preventDefault();
    toast(desktop ? 'Restart the app to drag plugins into Live' : 'Dragging into Live works in the desktop app');
    return;
  }
  // A real file drag: the app hands Live a small preset (.adv) that contains just this plug-in.
  e.preventDefault();
  desktop.startPluginDrag(p.id, pluginDragIcon(p.name, p.vendor, getState().settings.accent));
}

function PluginDetail({ p }: { p: PluginInfo | undefined }) {
  const fav = useStore((s) => (p ? s.pluginFavorites.includes(p.id) : false));
  const images = useImages();
  const live = useLive();
  const [zoom, setZoom] = useState(false);
  const [dropping, setDropping] = useState(false);
  if (!p) return <section className="detail empty-detail">Pick a plugin. Drag it into Live, or double-click / Enter to load it.</section>;
  const shot = images[`plugin-shot:${p.id}`];

  return (
    <section
      className={'detail plugin-detail' + (dropping ? ' dropping' : '')}
      onContextMenu={(e) => openMenu(e, pluginMenu(p, fav, !!shot))}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        const img = imageFrom(e.dataTransfer);
        if (!img) return;
        e.preventDefault();
        setPluginScreenshot(p.id, img);
      }}
    >
      <div className="plugin-detail-head">
        <Thumb p={p} size={48} />
        <div className="plugin-detail-title">
          <h2 title={p.name}>{p.name}</h2>
          <div className="meta-type">{[p.vendor, p.version && `v${p.version}`, p.format, KIND_LABEL[p.kind]].filter(Boolean).join(' · ')}</div>
          {p.categories.length > 0 && (
            <div className="chip-grid">
              {p.categories.map((c) => (
                <span key={c} className="chip auto">{c}</span>
              ))}
            </div>
          )}
        </div>
        <button className={'icon-btn star' + (fav ? ' on' : '')} onClick={() => togglePluginFavorite(p.id)} aria-label="Favorite">
          <Star size={14} fill={fav ? 'currentColor' : 'none'} />
        </button>
      </div>

      {shot ? (
        <button className="plugin-shot" onClick={() => setZoom(true)} title="Click to enlarge · Ctrl+V replaces it">
          <img src={shot} alt={`${p.name} screenshot`} draggable={false} />
        </button>
      ) : (
        <button className="plugin-shot empty" onClick={() => pasteScreenshotFromClipboard(p.id)} title="Take a screenshot with Win+Shift+S, then press Ctrl+V">
          <ClipboardPaste size={16} />
          <span>Win+Shift+S, then Ctrl+V to add a screenshot · or drop an image here</span>
        </button>
      )}

      {p.path ? (
        <button className="plugin-path" onClick={() => revealPlugin(p.id)} title="Show in Explorer">
          {p.path}
        </button>
      ) : (
        <span className="plugin-path builtin">built into Ableton Live</span>
      )}
      <div className="controls">
        <button className="btn primary" onClick={() => loadPluginIntoLive(p)} disabled={!live.connected} title={live.connected ? 'Enter' : 'Live is not connected – drag the plugin into Live instead'}>
          <ArrowRightToLine size={13} /> load into Ableton
        </button>
        <span className="plugin-hint">{p.kind === 'instrument' ? 'on a new MIDI track' : 'on the selected track'} · or drag it into Live</span>
      </div>

      {zoom &&
        shot &&
        createPortal(
          // Rendered on the app root: the detail panel's glass blur would otherwise clip it.
          <div className="lightbox" onClick={() => setZoom(false)} role="dialog" aria-label={`${p.name} screenshot`}>
            <img src={shot} alt="" />
          </div>,
          document.querySelector('.app') ?? document.body,
        )}
    </section>
  );
}

export function PluginBrowser({ filter }: { filter: PluginFilter }) {
  const { status, payload } = usePlugins();
  const query = useStore((s) => s.query);
  const favorites = useStore((s) => s.pluginFavorites);
  const focused = useStore((s) => s.pluginFocused);
  const images = useImages();
  const [vendor, setVendor] = useState('');
  const [source, setSource] = useState<'all' | 'live' | 'third'>('all');
  const [sort, setSort] = useState<'name' | 'vendor'>('name');
  const live = useLive();

  useEffect(() => {
    loadPlugins();
  }, []);

  // Once Live is connected, add devices its browser has beyond the built-in list (Max for Live, Packs).
  useEffect(() => {
    if (live.connected && status === 'ready') syncLiveDevices();
  }, [live.connected, status]);

  // Ctrl+V with a screenshot in the clipboard attaches it to the selected plugin.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const id = getState().pluginFocused;
      const img = imageFrom(e.clipboardData);
      if (!id || !img) return;
      e.preventDefault();
      setPluginScreenshot(id, img);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const all = payload?.plugins ?? [];
  const vendors = useMemo(() => [...new Set(all.map((p) => p.vendor))].sort((a, b) => a.localeCompare(b)), [all]);

  const list = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    const favSet = new Set(favorites);
    const out = all.filter((p) => {
      if (filter === 'instrument' && p.kind !== 'instrument') return false;
      if (filter === 'effect' && p.kind === 'instrument') return false;
      if (filter === 'favorites' && !favSet.has(p.id)) return false;
      if (vendor && p.vendor !== vendor) return false;
      if (source === 'live' && p.format !== 'Live') return false;
      if (source === 'third' && p.format === 'Live') return false;
      if (tokens.length) {
        const hay = `${p.name} ${p.vendor} ${p.categories.join(' ')} ${p.format} ${KIND_LABEL[p.kind]}`.toLowerCase();
        if (!tokens.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
    if (sort === 'vendor') out.sort((a, b) => a.vendor.localeCompare(b.vendor) || a.name.localeCompare(b.name));
    return out;
  }, [all, filter, vendor, source, query, favorites, sort]);

  currentPluginOrder = list.map((p) => p.id);
  const focusedPlugin = focused ? all.find((p) => p.id === focused) : undefined;

  return (
    <>
      <div className="view-header">
        <div className="view-title">
          <h1>{FILTER_LABEL[filter]}</h1>
          <span className="view-count">{list.length} of {all.length}</span>
          <span className="spacer" />
          <button className="btn" onClick={() => loadPlugins(true)} title="Read the plug-in list from Live again (after installing or rescanning plug-ins in Live)">
            <RefreshCw size={13} /> from Live
          </button>
        </div>
      </div>
      <div className="filterbar">
        <div className="segmented small">
          {([['all', 'all'], ['live', 'Live'], ['third', 'plug-ins']] as const).map(([k, label]) => (
            <button key={k} className={source === k ? 'on' : ''} onClick={() => setSource(k)} title={k === 'live' ? 'Ableton’s own devices' : k === 'third' ? 'VST3 / VST2 plug-ins' : 'everything'}>
              {label}
            </button>
          ))}
        </div>
        <select className="filter-select" value={vendor} onChange={(e) => setVendor(e.target.value)} aria-label="Vendor">
          <option value="">all vendors</option>
          {vendors.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
        <div className="segmented small">
          {(['name', 'vendor'] as const).map((s) => (
            <button key={s} className={sort === s ? 'on' : ''} onClick={() => setSort(s)}>by {s}</button>
          ))}
        </div>
      </div>
      <div className="list plugin-list">
        {status === 'loading' && <div className="empty">Reading plug-ins from Live…</div>}
        {status === 'ready' && list.length === 0 && (
          <div className="empty">{filter === 'favorites' ? 'No favorite plugins yet. Press F or click the star.' : 'Nothing matches.'}</div>
        )}
        {list.map((p) => {
          const fav = favorites.includes(p.id);
          return (
            <div
              key={p.id}
              className={'plugin-row' + (focused === p.id ? ' selected focused' : '')}
              draggable
              onMouseDown={() => desktop?.prefetchPluginFile?.(p.id)}
              onDragStart={(e) => startDrag(e, p)}
              onClick={() => setState({ pluginFocused: p.id })}
              onDoubleClick={() => loadPluginIntoLive(p)}
              onContextMenu={(e) => {
                setState({ pluginFocused: p.id });
                openMenu(e, pluginMenu(p, fav, !!images[`plugin-shot:${p.id}`]));
              }}
            >
              <Thumb p={p} size={30} />
              <span className="plugin-name">
                <b>{p.name}</b>
                <em>{p.vendor}</em>
              </span>
              <span className="plugin-cats">{p.categories.slice(0, 2).join(' · ')}</span>
              <span className={'badge' + (p.format === 'Live' ? ' live' : '')}>{p.format}</span>
              <button
                className={'cell star' + (fav ? ' on' : '')}
                onClick={(e) => {
                  e.stopPropagation();
                  togglePluginFavorite(p.id);
                }}
                aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Star size={12} fill={fav ? 'currentColor' : 'none'} />
              </button>
            </div>
          );
        })}
      </div>
      <PluginDetail p={focusedPlugin} />
    </>
  );
}
