import { memo, useEffect, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ChevronRight, Folder, GripVertical, Star } from 'lucide-react';
import type { LibraryItem } from '../../shared/types';
import { folderFileIds, type FolderNode, type LibIndex } from '../lib/library';
import { currentOrder, useTagResolver, type Row } from '../lib/query';
import { useAnalysis, usePlayback } from '../lib/audio';
import { fmtBpm, fmtDuration, capitalize } from '../lib/format';
import { loadIntoAbleton, playItem } from '../lib/player';
import { fileUrl } from '../lib/api';
import { folderMenu, sampleMenu } from '../lib/menus';
import { getState, navigate, openMenu, selectItem, setState, toggleFavorite, useStore, type SortCol } from '../state/store';
import { formatBadge, TYPE_ICONS } from './icons';
import { MiniWave } from './Waveforms';
import { desktop, dragIcon, DRAG_TYPE } from '../lib/desktop';

const NO_TAGS: string[] = [];

function LengthCell({ item }: { item: LibraryItem }) {
  const a = useAnalysis(item.duration == null ? item.id : null);
  const d = item.duration ?? (a && a !== 'error' ? a.duration : null);
  return <span className="cell num">{fmtDuration(d)}</span>;
}

interface ItemRowProps {
  item: LibraryItem;
  selected: boolean;
  focused: boolean;
  playing: boolean;
  fav: boolean;
  tags: string[];
  waveColor: string;
  showWave: boolean;
  cols: { type: boolean; tags: boolean; bpm: boolean; key: boolean; length: boolean };
  crateId: string | null;
}

const ItemRow = memo(function ItemRow({ item, selected, focused, playing, fav, tags, waveColor, showWave, cols, crateId }: ItemRowProps) {
  const TypeIcon = TYPE_ICONS[item.type];
  const badge = cols.type ? formatBadge(item.format, item.ext) : null;

  const onClick = (e: React.MouseEvent) => {
    const ctrl = e.ctrlKey || e.metaKey;
    selectItem(item.id, { ctrl, shift: e.shiftKey }, currentOrder);
    if (!ctrl && !e.shiftKey && item.type === 'audio') playItem(item);
  };

  const dragIds = () => {
    const s = getState();
    return s.selected.includes(item.id) ? s.selected : [item.id];
  };

  const onDragStart = (e: React.DragEvent) => {
    const ids = dragIds();
    if (desktop) {
      // Real file drag: Ableton, plugins and Explorer accept it, and our crates map the files back to ids.
      e.preventDefault();
      desktop.startDrag(ids, dragIcon(item, ids.length, waveColor));
      return;
    }
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(ids));
    e.dataTransfer.setData('DownloadURL', `application/octet-stream:${item.name}.${item.ext}:${location.origin}${fileUrl(item.id)}`);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const onContextMenu = (e: React.MouseEvent) => {
    const s = getState();
    const inSel = s.selected.includes(item.id);
    if (!inSel) selectItem(item.id, {}, currentOrder);
    openMenu(e, sampleMenu(item, inSel ? s.selected : [item.id], crateId));
  };

  return (
    <div
      className={'row' + (selected ? ' selected' : '') + (focused ? ' focused' : '') + (playing ? ' playing' : '')}
      onClick={onClick}
      onDoubleClick={() => loadIntoAbleton(item)}
      onContextMenu={onContextMenu}
      onMouseDown={desktop ? () => desktop!.prefetchPaths(dragIds()) : undefined}
      draggable
      onDragStart={onDragStart}
    >
      <span className="cell grip"><GripVertical size={12} /></span>
      <span className="cell wave">
        {item.type === 'audio' && showWave ? <MiniWave item={item} color={waveColor} /> : <TypeIcon size={14} />}
      </span>
      <span className="cell name">
        {badge && <span className="badge">{badge}</span>}
        <span className="name-text">{item.name}</span>
      </span>
      {cols.tags && (
        <span className="cell tags">
          {tags.slice(0, 3).map((t) => (
            <span key={t} className="chip mini">#{capitalize(t)}</span>
          ))}
        </span>
      )}
      {cols.bpm && <span className="cell num">{fmtBpm(item.bpm)}</span>}
      {cols.key && <span className="cell num key">{item.key ?? ''}</span>}
      {cols.length && <LengthCell item={item} />}
      <button
        className={'cell star' + (fav ? ' on' : '')}
        onClick={(e) => {
          e.stopPropagation();
          toggleFavorite(item.id);
        }}
        aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}
      >
        <Star size={12} fill={fav ? 'currentColor' : 'none'} />
      </button>
    </div>
  );
});

function FolderRow({ node, index, ownTags }: { node: FolderNode; index: LibIndex; ownTags: string[] }) {
  return (
    <div
      className="row folder-row"
      onClick={() => navigate({ kind: 'folder', root: node.root, dir: node.dir })}
      onContextMenu={(e) => openMenu(e, folderMenu(node))}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(folderFileIds(index, node.key)));
        e.dataTransfer.effectAllowed = 'copy';
      }}
      title="Drag onto a crate to add every file in this folder"
    >
      <span className="cell grip"><GripVertical size={12} /></span>
      <span className="cell wave"><Folder size={15} /></span>
      <span className="cell name">
        <span className="name-text">{node.name}</span>
        {ownTags.slice(0, 3).map((t) => (
          <span key={t} className="chip mini folder-tag">#{capitalize(t)}</span>
        ))}
      </span>
      <span className="cell folder-count">{node.total.toLocaleString()}</span>
      <ChevronRight size={13} className="folder-chevron" />
    </div>
  );
}

function HeaderCell({ col, label, className }: { col: SortCol; label: string; className?: string }) {
  const sort = useStore((s) => s.sort);
  const active = sort.col === col;
  return (
    <button
      className={'hcell ' + (className ?? '') + (active ? ' active' : '')}
      onClick={() => setState({ sort: { col, dir: active ? (sort.dir === 1 ? -1 : 1) : 1 } })}
    >
      {label}
      {active && (sort.dir === 1 ? <ArrowUp size={10} /> : <ArrowDown size={10} />)}
    </button>
  );
}

export function SampleList({ index, rows }: { index: LibIndex; rows: Row[] }) {
  const parentRef = useRef<HTMLDivElement>(null);
  const settings = useStore((s) => s.settings);
  const selected = useStore((s) => s.selected);
  const focused = useStore((s) => s.focused);
  const favorites = useStore((s) => s.favorites);
  const folderTags = useStore((s) => s.folderTags);
  const view = useStore((s) => s.view);
  const tagsOf = useTagResolver(index);
  const playing = usePlayback();
  const rowH = settings.density === 'compact' ? 28 : 34;
  const cols = settings.columns;
  const crateId = view.kind === 'crate' ? view.id : null;
  const waveColor = settings.waveColor ?? settings.accent;

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowH,
    overscan: 12,
    getItemKey: (i) => {
      const r = rows[i];
      return r.t === 'folder' ? 'f:' + r.node.key : r.item.id;
    },
  });

  useEffect(() => virtualizer.measure(), [rowH, virtualizer]);

  // Keep the focused row visible when it changes from the keyboard.
  useEffect(() => {
    if (!focused) return;
    const i = rows.findIndex((r) => r.t === 'item' && r.item.id === focused);
    if (i >= 0) virtualizer.scrollToIndex(i, { align: 'auto' });
  }, [focused]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    parentRef.current?.scrollTo({ top: 0 });
  }, [view]);

  const selSet = new Set(selected);
  const favSet = new Set(favorites);
  const grid = (withTags: boolean) =>
    ['14px', '56px', 'minmax(0, 1fr)', withTags ? 'minmax(0, 0.55fr)' : null, cols.bpm ? '34px' : null, cols.key ? '34px' : null, cols.length ? '40px' : null, '22px']
      .filter(Boolean)
      .join(' ');

  return (
    <div className="list-wrap" style={{ ['--grid' as string]: grid(cols.tags), ['--grid-narrow' as string]: grid(false) }}>
      <div className="list-header">
        <span />
        <span />
        <HeaderCell col="name" label="name" />
        {cols.tags && <span className="hcell static tags">tags</span>}
        {cols.bpm && <HeaderCell col="bpm" label="bpm" className="num" />}
        {cols.key && <HeaderCell col="key" label="key" className="num" />}
        {cols.length && <HeaderCell col="length" label="len" className="num" />}
        <span />
      </div>
      <div className="list" ref={parentRef}>
        {rows.length === 0 ? (
          <div className="empty">
            {view.kind === 'crate'
              ? 'Empty crate. Drag samples or folders onto its tile, or right-click → Add to crate.'
              : view.kind === 'favorites'
                ? 'No favorites yet. Press F or click the star.'
                : 'Nothing matches.'}
          </div>
        ) : (
          <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
            {virtualizer.getVirtualItems().map((vi) => {
              const r = rows[vi.index];
              return (
                <div key={vi.key} className="vrow" style={{ height: rowH, transform: `translateY(${vi.start}px)` }}>
                  {r.t === 'folder' ? (
                    <FolderRow node={r.node} index={index} ownTags={folderTags[r.node.key] ?? NO_TAGS} />
                  ) : (
                    <ItemRow
                      item={r.item}
                      selected={selSet.has(r.item.id)}
                      focused={focused === r.item.id}
                      playing={playing?.id === r.item.id}
                      fav={favSet.has(r.item.id)}
                      tags={tagsOf(r.item)}
                      waveColor={waveColor}
                      showWave={settings.rowWaveforms}
                      cols={cols}
                      crateId={crateId}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
