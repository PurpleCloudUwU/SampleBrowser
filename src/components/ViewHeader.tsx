import { useState } from 'react';
import { Copy, ExternalLink, Folder, FolderTree, Sparkles, Tag, Wand2, X } from 'lucide-react';
import { folderKey, type LibIndex } from '../lib/library';
import { folderTagSources } from '../lib/query';
import { editFolderTags, folderMenu } from '../lib/menus';
import { capitalize } from '../lib/format';
import { navigate, openMenu, setFolderTags, setState, useStore, type View } from '../state/store';
import { Popover } from './Overlays';
import { categoryIcon } from './icons';
import { pluginViewLabel } from './PluginBrowser';

export function viewLabel(view: View, index: LibIndex | null, crates: { id: string; name: string }[]): string {
  switch (view.kind) {
    case 'all': return 'library';
    case 'favorites': return 'favorites';
    case 'recent': return 'recent';
    case 'duplicates': return 'duplicates';
    case 'category': return view.name;
    case 'crate': return crates.find((c) => c.id === view.id)?.name ?? 'crate';
    case 'plugins': return pluginViewLabel(view.filter);
    case 'splice': return 'Splice';
    case 'folder': {
      if (view.dir) return view.dir.slice(view.dir.lastIndexOf('/') + 1);
      return index?.payload.roots.find((r) => r.id === view.root)?.label ?? view.root;
    }
  }
}

function AutoSort({ index }: { index: LibIndex }) {
  const [open, setOpen] = useState(false);
  const categorized = index.items.filter((i) => i.category).length;
  const withBpm = index.items.filter((i) => i.bpm).length;
  const withKey = index.items.filter((i) => i.key).length;
  const dupFiles = index.dupGroups.reduce((n, g) => n + g.length, 0);
  const total = index.items.length;
  const pct = (n: number) => `${Math.round((n / Math.max(1, total)) * 100)}%`;
  return (
    <div className="anchor">
      <button className="btn" onClick={() => setOpen((o) => !o)}>
        <Wand2 size={13} /> auto-sort
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align="right" width={250}>
        <div className="pop-title">sorted from file & folder names</div>
        <div className="stat-row"><span>category</span><b>{categorized.toLocaleString()}</b><em>{pct(categorized)}</em></div>
        <div className="stat-row"><span>bpm</span><b>{withBpm.toLocaleString()}</b><em>{pct(withBpm)}</em></div>
        <div className="stat-row"><span>key</span><b>{withKey.toLocaleString()}</b><em>{pct(withKey)}</em></div>
        <button className="btn wide" disabled={!dupFiles} onClick={() => { setOpen(false); navigate({ kind: 'duplicates' }); }}>
          <Copy size={13} /> show {index.dupGroups.length} duplicate groups
        </button>
        <button className="btn wide" disabled title="Phase 4">
          <Sparkles size={13} /> analyze audio (bpm, key) · phase 4
        </button>
        <button className="btn wide" disabled title="Phase 4">
          <Sparkles size={13} /> find similar sounds · phase 4
        </button>
      </Popover>
    </div>
  );
}

/** Breadcrumb for a folder path; every segment has the folder right-click menu. */
export function FolderCrumbs({ index, root, dir }: { index: LibIndex; root: string; dir: string }) {
  const segs = dir ? dir.split('/') : [];
  const rootLabel = index.payload.roots.find((r) => r.id === root)?.label ?? root;
  const crumb = (label: string, d: string) => {
    const node = index.folders.get(folderKey(root, d));
    return (
      <button
        onClick={() => navigate({ kind: 'folder', root, dir: d })}
        onContextMenu={node ? (e) => openMenu(e, folderMenu(node)) : undefined}
      >
        {label}
      </button>
    );
  };
  return (
    <div className="crumbs">
      {crumb(rootLabel, '')}
      {segs.map((s, i) => (
        <span key={i}>
          <span className="crumb-sep">›</span>
          {crumb(s, segs.slice(0, i + 1).join('/'))}
        </span>
      ))}
    </div>
  );
}

function FolderTagsRow({ index, root, dir }: { index: LibIndex; root: string; dir: string }) {
  const folderTags = useStore((s) => s.folderTags);
  const key = folderKey(root, dir);
  const node = index.folders.get(key);
  if (!node) return null;
  const own = folderTags[key] ?? [];
  const inherited = node.parent ? folderTagSources(index, folderTags, node.parent).filter((i) => !own.includes(i.tag)) : [];
  return (
    <div className="folder-tags">
      {inherited.map((i) => (
        <span key={i.tag} className="chip folder" title={`from ${i.from}`}>
          <Folder size={10} />#{capitalize(i.tag)}
        </span>
      ))}
      {own.map((t) => (
        <span key={t} className="chip">
          #{capitalize(t)}
          <button onClick={() => setFolderTags(key, own.filter((x) => x !== t))} aria-label={`Remove folder tag ${t}`}><X size={10} /></button>
        </span>
      ))}
      <button className="chip add" onClick={() => editFolderTags(node)} title="Tags here apply to every file in this folder">
        <Tag size={10} /> {own.length ? 'edit' : 'tag this folder'}
      </button>
    </div>
  );
}

export function ViewHeader({ index, count }: { index: LibIndex; count: number }) {
  const view = useStore((s) => s.view);
  const crates = useStore((s) => s.crates);
  const browse = useStore((s) => s.browseFolders);
  const label = viewLabel(view, index, crates);
  const crate = view.kind === 'crate' ? crates.find((c) => c.id === view.id) : null;
  const Icon = view.kind === 'category' ? categoryIcon(view.name) : null;

  return (
    <div className="view-header">
      <div className="view-title">
        {crate && <span className="view-swatch" style={{ background: crate.color }} />}
        {Icon && <Icon size={15} className="view-icon" />}
        <h1>{label}</h1>
        <span className="view-count">{count.toLocaleString()} items</span>
        <span className="spacer" />
        {view.kind === 'folder' && view.root.startsWith('splice') && (
          <a className="btn" href="https://splice.com/sounds" target="_blank" rel="noreferrer" title="Find and download sounds in Splice. New downloads appear here automatically.">
            <ExternalLink size={13} /> open Splice
          </a>
        )}
        {view.kind === 'folder' && (
          <button className={'btn' + (browse ? ' on' : '')} onClick={() => setState({ browseFolders: !browse })} title={browse ? 'Showing subfolders – click to list all files' : 'Listing all files – click to browse subfolders'}>
            <FolderTree size={13} /> {browse ? 'folders' : 'flat'}
          </button>
        )}
        <AutoSort index={index} />
      </div>
      {view.kind === 'folder' && (
        <>
          {view.dir && <FolderCrumbs index={index} root={view.root} dir={view.dir} />}
          <FolderTagsRow index={index} root={view.root} dir={view.dir} />
        </>
      )}
    </div>
  );
}
