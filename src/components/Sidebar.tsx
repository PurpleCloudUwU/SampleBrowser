import { useState } from 'react';
import {
  AudioLines, ChevronDown, ChevronRight, Clock, CloudDownload, Eye, Folder, FolderOpen, Library, Minus, Pencil, Piano, Plug, Plus,
  Search as SearchIcon, Star, Trash2, type LucideIcon,
} from 'lucide-react';
import type { LibIndex } from '../lib/library';
import { folderKey } from '../lib/library';
import { useImages } from '../lib/images';
import { categoryMenu, crateMenu, folderMenu } from '../lib/menus';
import {
  addToCrate, applySearch, createCrate, deleteSearch, moveSection, moveTile, navigate, openMenu, promptText,
  renameSearch, showHiddenTiles, toast, toggleSection, useStore, type MenuItem, type SectionId, type View,
} from '../state/store';
import { categoryHue, categoryIcon } from './icons';
import { acceptsSamples, idsFromDrop } from '../lib/desktop';

const SECTION_TYPE = 'application/x-sidebar-section';
const tileType = (section: SectionId) => `application/x-tile-${section}`;

interface TileDef {
  id: string;
  label: string;
  title?: string;
  active?: boolean;
  onClick: () => void;
  menu?: () => MenuItem[];
  face: React.ReactNode;
  faceStyle?: React.CSSProperties;
  onDropIds?: (ids: string[]) => void;
  fixed?: boolean;
}

type DropPos = { id: string; after: boolean } | null;

function Tile({ def, section, dropPos, setDropPos, order }: { def: TileDef; section: SectionId; dropPos: DropPos; setDropPos: (p: DropPos) => void; order: string[] }) {
  const [sampleOver, setSampleOver] = useState(false);
  const type = tileType(section);

  const onDragOver = (e: React.DragEvent) => {
    const types = e.dataTransfer.types;
    if (def.onDropIds && acceptsSamples(e.dataTransfer)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setSampleOver(true);
    } else if (!def.fixed && types.includes(type)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const r = e.currentTarget.getBoundingClientRect();
      const after = e.clientY > r.top + r.height / 2;
      if (dropPos?.id !== def.id || dropPos.after !== after) setDropPos({ id: def.id, after });
    }
  };

  const onDrop = (e: React.DragEvent) => {
    setSampleOver(false);
    if (def.onDropIds && acceptsSamples(e.dataTransfer)) {
      e.preventDefault();
      const onDropIds = def.onDropIds;
      idsFromDrop(e.dataTransfer).then((ids) => {
        if (ids.length) onDropIds(ids);
        else toast('Those files are not in your library folders');
      });
      return;
    }
    const moved = e.dataTransfer.getData(type);
    if (moved && dropPos && moved !== def.id) {
      e.preventDefault();
      moveTile(section, moved, def.id, dropPos.after, order);
    }
    setDropPos(null);
  };

  const hint = dropPos?.id === def.id ? (dropPos.after ? ' drop-after' : ' drop-before') : '';

  return (
    <button
      className={'tile' + (def.active ? ' active' : '') + (sampleOver ? ' drop' : '') + hint}
      onClick={def.onClick}
      onContextMenu={def.menu ? (e) => openMenu(e, def.menu!()) : undefined}
      title={def.title ?? def.label}
      draggable={!def.fixed}
      onDragStart={(e) => {
        e.dataTransfer.setData(type, def.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() => setDropPos(null)}
      onDragOver={onDragOver}
      onDragLeave={() => {
        setSampleOver(false);
      }}
      onDrop={onDrop}
    >
      <span className="tile-face" style={def.faceStyle}>{def.face}</span>
      <span className="tile-label">{def.label}</span>
    </button>
  );
}

function Section({ id, label, tiles, extra, sectionDrop, setSectionDrop, hiddenCount, onAdd }: {
  id: SectionId;
  label: string;
  tiles: TileDef[];
  extra?: TileDef;
  sectionDrop: DropPos;
  setSectionDrop: (p: DropPos) => void;
  hiddenCount: number;
  onAdd?: () => void;
}) {
  const collapsed = useStore((s) => s.sidebar.collapsed.includes(id));
  const [dropPos, setDropPos] = useState<DropPos>(null);
  const order = tiles.map((t) => t.id);
  const sectionHint = sectionDrop?.id === id ? (sectionDrop.after ? ' drop-after' : ' drop-before') : '';

  const menu: MenuItem[] = [
    { label, header: true },
    { label: collapsed ? 'Expand' : 'Collapse', icon: collapsed ? ChevronDown : Minus, onClick: () => toggleSection(id) },
    ...(onAdd ? [{ label: 'New crate…', icon: Plus, onClick: onAdd }] : []),
    ...(hiddenCount ? [{ label: `Show ${hiddenCount} hidden`, icon: Eye, onClick: () => showHiddenTiles(id) }] : []),
  ];

  return (
    <div
      className={'side-group' + sectionHint}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(SECTION_TYPE)) return;
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        const after = e.clientY > r.top + r.height / 2;
        if (sectionDrop?.id !== id || sectionDrop.after !== after) setSectionDrop({ id, after });
      }}
      onDrop={(e) => {
        const moved = e.dataTransfer.getData(SECTION_TYPE) as SectionId;
        if (moved && sectionDrop && moved !== id) {
          e.preventDefault();
          moveSection(moved, id, sectionDrop.after);
        }
        setSectionDrop(null);
      }}
    >
      <div
        className="side-section"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(SECTION_TYPE, id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => setSectionDrop(null)}
        onContextMenu={(e) => openMenu(e, menu)}
        title="Click to collapse · drag to move"
      >
        <button className="side-toggle" onClick={() => toggleSection(id)} aria-expanded={!collapsed}>
          {collapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
          <span>{label}</span>
          {collapsed && <em>{tiles.length}</em>}
        </button>
        {onAdd && !collapsed && (
          <button className="side-add" onClick={onAdd} aria-label="New crate">
            <Plus size={11} />
          </button>
        )}
      </div>
      {!collapsed && (
        <div className="side-tiles" onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropPos(null)}>
          {tiles.map((t) => (
            <Tile key={t.id} def={t} section={id} dropPos={dropPos} setDropPos={setDropPos} order={order} />
          ))}
          {extra && <Tile def={extra} section={id} dropPos={null} setDropPos={() => {}} order={order} />}
        </div>
      )}
    </div>
  );
}

function IconFace({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon size={18} strokeWidth={1.75} />;
}

function applyOrder(tiles: TileDef[], order: string[] | undefined): TileDef[] {
  if (!order?.length) return tiles;
  const pos = new Map(order.map((id, i) => [id, i]));
  return [...tiles].sort((a, b) => (pos.get(a.id) ?? 1e6 + tiles.indexOf(a)) - (pos.get(b.id) ?? 1e6 + tiles.indexOf(b)));
}

const SECTION_LABELS: Record<SectionId, string> = {
  library: 'library', folders: 'folders', splice: 'splice', sounds: 'sounds', plugins: 'plugins', crates: 'crates', searches: 'searches',
};

export function Sidebar({ index }: { index: LibIndex | null }) {
  const view = useStore((s) => s.view);
  const crates = useStore((s) => s.crates);
  const searches = useStore((s) => s.searches);
  const pinned = useStore((s) => s.pinnedFolders);
  const layout = useStore((s) => s.sidebar);
  const favCount = useStore((s) => s.favorites.length);
  const images = useImages();
  const [sectionDrop, setSectionDrop] = useState<DropPos>(null);
  const is = (v: View) => JSON.stringify(v) === JSON.stringify(view);

  const newCrate = async (ids: string[] = []) => {
    const name = await promptText('New crate', '', 'e.g. bass good');
    if (name) createCrate(name, ids);
  };

  const pinnedActiveKey = view.kind === 'folder' ? pinned.find((p) => p.key === folderKey(view.root, view.dir))?.key : undefined;

  const tiles: Record<SectionId, TileDef[]> = {
    library: [
      { id: 'all', label: 'library', active: is({ kind: 'all' }), onClick: () => navigate({ kind: 'all' }), face: <IconFace icon={Library} />, title: `All files (${index?.items.length ?? 0})` },
      { id: 'favorites', label: 'favorites', active: is({ kind: 'favorites' }), onClick: () => navigate({ kind: 'favorites' }), face: <IconFace icon={Star} />, title: `Favorites (${favCount})` },
      { id: 'recent', label: 'recent', active: is({ kind: 'recent' }), onClick: () => navigate({ kind: 'recent' }), face: <IconFace icon={Clock} /> },
    ],
    splice: [
      {
        id: 'browse',
        label: 'browse',
        title: 'Splice: search, preview and download – downloads land in your library',
        active: is({ kind: 'splice' }),
        onClick: () => navigate({ kind: 'splice' }),
        face: <IconFace icon={CloudDownload} />,
        faceStyle: { background: 'var(--accent-soft)', color: 'var(--accent-text)' },
      },
    ],
    folders: index
      ? [
          ...index.payload.roots
            .filter((r) => r.exists && (index.folders.get(folderKey(r.id, ''))?.total ?? 0) > 0)
            .map((r): TileDef => {
              const node = index.folders.get(folderKey(r.id, ''))!;
              return {
                id: 'root:' + r.id,
                label: r.label,
                title: `${r.path} (${node.total.toLocaleString()})`,
                active: view.kind === 'folder' && view.root === r.id && !pinnedActiveKey,
                onClick: () => navigate({ kind: 'folder', root: r.id, dir: '' }),
                menu: () => folderMenu(node, { section: 'folders', tileId: 'root:' + r.id }),
                face: <IconFace icon={Folder} />,
                onDropIds: undefined,
              };
            }),
          ...pinned
            .map((p): TileDef | null => {
              const node = index.folders.get(p.key);
              if (!node) return null;
              const label = p.label ?? node.name;
              return {
                id: 'pin:' + p.key,
                label,
                title: `${label} (${node.total.toLocaleString()}) – pinned folder`,
                active: pinnedActiveKey === p.key,
                onClick: () => navigate({ kind: 'folder', root: node.root, dir: node.dir }),
                menu: () => folderMenu(node, { pinnedLabel: label }),
                face: <FolderOpen size={18} strokeWidth={1.75} />,
                faceStyle: { background: 'var(--accent-soft)', color: 'var(--accent-text)' },
              };
            })
            .filter((t): t is TileDef => !!t),
        ]
      : [],
    sounds: (index?.categories ?? []).map((c): TileDef => {
      const img = images[`cat:${c.name}`];
      const hue = categoryHue(c.name);
      const Icon = categoryIcon(c.name);
      return {
        id: c.name,
        label: c.name,
        title: `${c.name} (${c.count.toLocaleString()}) – right-click for options`,
        active: is({ kind: 'category', name: c.name }),
        onClick: () => navigate({ kind: 'category', name: c.name }),
        menu: () => categoryMenu(c.name, !!img),
        faceStyle: img ? { backgroundImage: `url(${img})` } : { background: `hsl(${hue} 45% 22%)`, color: `hsl(${hue} 80% 80%)` },
        face: img ? null : <Icon size={18} strokeWidth={1.75} />,
      };
    }),
    plugins: ([
      ['all', 'all', Plug],
      ['instrument', 'instruments', Piano],
      ['effect', 'effects', AudioLines],
      ['favorites', 'favorites', Star],
    ] as const).map(([filter, label, Icon]): TileDef => ({
      id: filter,
      label,
      title: filter === 'all' ? 'All plugins Live knows' : label === 'favorites' ? 'Favorite plugins' : `Plugins: ${label}`,
      active: is({ kind: 'plugins', filter }),
      onClick: () => navigate({ kind: 'plugins', filter }),
      face: <IconFace icon={Icon} />,
      faceStyle: filter === 'all' ? { background: 'var(--accent-soft)', color: 'var(--accent-text)' } : undefined,
    })),
    crates: crates.map((c): TileDef => ({
      id: c.id,
      label: c.name,
      title: `${c.name} (${c.items.length}) – drop samples or folders here`,
      active: is({ kind: 'crate', id: c.id }),
      onClick: () => navigate({ kind: 'crate', id: c.id }),
      menu: () => crateMenu(c),
      faceStyle: { background: c.color, color: 'rgb(0 0 0 / .72)' },
      face: <span className="tile-count">{c.items.length}</span>,
      onDropIds: (ids) => addToCrate(c.id, ids),
    })),
    searches: searches.map((s): TileDef => ({
      id: s.id,
      label: s.name,
      onClick: () => applySearch(s),
      face: <SearchIcon size={15} />,
      menu: () => [
        { label: s.name, header: true },
        { label: 'Rename…', icon: Pencil, onClick: async () => { const n = await promptText('Rename search', s.name); if (n) renameSearch(s.id, n); } },
        { label: 'Delete search', icon: Trash2, danger: true, onClick: () => deleteSearch(s.id) },
      ],
    })),
  };

  const newCrateTile: TileDef = {
    id: '__new',
    label: 'new',
    fixed: true,
    onClick: () => newCrate(),
    face: <Plus size={16} />,
    faceStyle: { background: 'transparent', border: '1px dashed var(--line-strong)' },
    onDropIds: (ids) => newCrate(ids),
    title: 'New crate (or drop samples / folders here)',
  };

  return (
    <nav className="sidebar" aria-label="Library">
      {layout.order.map((id) => {
        const hidden = layout.hidden.filter((h) => h.startsWith(id + ':')).map((h) => h.slice(id.length + 1));
        if (!tiles[id]) return null; // section from a newer/older version: skip instead of crashing
        const visible = applyOrder(tiles[id], layout.tileOrder[id]).filter((t) => !hidden.includes(t.id));
        if (id === 'searches' && !visible.length && !hidden.length) return null;
        return (
          <Section
            key={id}
            id={id}
            label={SECTION_LABELS[id]}
            tiles={visible}
            extra={id === 'crates' ? newCrateTile : undefined}
            sectionDrop={sectionDrop}
            setSectionDrop={setSectionDrop}
            hiddenCount={hidden.length}
            onAdd={id === 'crates' ? () => newCrate() : undefined}
          />
        );
      })}
    </nav>
  );
}
