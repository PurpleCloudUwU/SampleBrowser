import {
  ArrowRightToLine, Copy, ExternalLink, FolderOpen, FolderPlus, ImagePlus, ImageOff, Palette, Pause, Pencil, Pin,
  PinOff, Play, Plus, Sparkles, Star, StarOff, Tag, Trash2, EyeOff, X,
} from 'lucide-react';
import type { LibraryItem } from '../../shared/types';
import { folderFileIds, folderKey, folderPathLabel, getLibraryIndex, type FolderNode } from './library';
import { filePathOf, revealFolder, revealInExplorer } from './api';
import { engine } from './audio';
import { loadIntoAbleton, togglePlay } from './player';
import { folderTagSources, inheritedFolderTags, knownTags } from './query';
import { pickImage, setImage } from './images';
import { desktop } from './desktop';
import { deleteItems } from './files';
import {
  addTagsToItems, addToCrate, createCrate, CRATE_COLORS, deleteCrate, getState, hideTile, navigate, openTagDialog,
  pinFolder, promptText, removeFromCrate, renamePinned, setFavorite, setFolderTags, setState, setUserTags, toast,
  unpinFolder, updateCrate, type Crate, type MenuItem, type SectionId,
} from '../state/store';

/** "Add to crate" submenu. A crate is checked when it already holds every id. */
export function crateSubmenu(ids: string[], newName = ''): MenuItem[] {
  const { crates } = getState();
  const items: MenuItem[] = crates.map((c) => {
    const have = new Set(c.items);
    const all = ids.every((id) => have.has(id));
    return {
      label: c.name,
      color: all ? undefined : c.color,
      checked: all,
      hint: String(c.items.length),
      onClick: () => (all ? removeFromCrate(c.id, ids) : addToCrate(c.id, ids)),
    };
  });
  if (items.length) items.push({ separator: true });
  items.push({
    label: 'New crate…',
    icon: Plus,
    onClick: async () => {
      const name = await promptText('New crate', newName, 'e.g. bass good');
      if (name) createCrate(name, ids);
    },
  });
  return items;
}

async function copyPath(id: string) {
  try {
    await navigator.clipboard.writeText(await filePathOf(id));
    toast('Path copied');
  } catch {
    toast('Could not copy the path');
  }
}

export async function editItemTags(ids: string[]) {
  const index = getLibraryIndex();
  if (!index) return;
  const { userTags, folderTags } = getState();
  const suggestions = knownTags(index, userTags, folderTags);
  if (ids.length === 1) {
    const it = index.byId.get(ids[0])!;
    const inherited = [
      ...it.tags.map((tag) => ({ tag, from: 'file name' })),
      ...folderTagSources(index, folderTags, folderKey(it.root, it.dir)),
    ];
    const tags = await openTagDialog({ title: `Tags · ${it.name}`, tags: userTags[it.id] ?? [], inherited, suggestions });
    if (tags) setUserTags(it.id, tags);
  } else {
    const tags = await openTagDialog({ title: `Add tags to ${ids.length} files`, tags: [], inherited: [], suggestions });
    if (tags?.length) {
      addTagsToItems(ids, tags);
      toast(`Tagged ${ids.length} files`);
    }
  }
}

export async function editFolderTags(node: FolderNode) {
  const index = getLibraryIndex();
  if (!index) return;
  const { userTags, folderTags } = getState();
  const inherited = node.parent ? folderTagSources(index, folderTags, node.parent) : [];
  const tags = await openTagDialog({
    title: `Folder tags · ${node.name}`,
    tags: folderTags[node.key] ?? [],
    inherited,
    suggestions: knownTags(index, userTags, folderTags),
  });
  if (tags) {
    setFolderTags(node.key, tags);
    if (tags.length) toast(`${node.total.toLocaleString()} files in ${node.name} now carry ${tags.map((t) => '#' + t).join(' ')}`);
  }
}

export function sampleMenu(item: LibraryItem, ids: string[], crateId: string | null): MenuItem[] {
  const { favorites, crates } = getState();
  const many = ids.length > 1;
  const allFav = ids.every((id) => favorites.includes(id));
  const crate = crateId ? crates.find((c) => c.id === crateId) : null;
  const isPlaying = engine.playing?.id === item.id;
  return [
    { label: many ? `${ids.length} files` : item.name, header: true },
    ...(!many
      ? [
          {
            label: isPlaying ? 'Pause' : getState().paused?.id === item.id ? 'Continue' : 'Play',
            icon: isPlaying ? Pause : Play,
            hint: 'Space',
            disabled: item.type !== 'audio',
            onClick: () => togglePlay(item),
          },
          { label: 'Load into Ableton', icon: ArrowRightToLine, hint: 'Enter', onClick: () => loadIntoAbleton(item) },
          { separator: true },
        ]
      : []),
    { label: many ? `Add ${ids.length} to crate` : 'Add to crate', icon: FolderPlus, submenu: crateSubmenu(ids) },
    ...(crate ? [{ label: `Remove from ${crate.name}`, icon: X, onClick: () => removeFromCrate(crate.id, ids) }] : []),
    {
      label: allFav ? 'Remove from favorites' : many ? `Add ${ids.length} to favorites` : 'Add to favorites',
      icon: allFav ? StarOff : Star,
      hint: many ? undefined : 'F',
      onClick: () => setFavorite(ids, !allFav),
    },
    { label: many ? `Add tags to ${ids.length} files…` : 'Tags…', icon: Tag, onClick: () => editItemTags(ids) },
    { separator: true },
    ...(!many
      ? [
          { label: 'Open containing folder', icon: FolderOpen, onClick: () => navigate({ kind: 'folder', root: item.root, dir: item.dir }) },
          { label: 'Show in Explorer', icon: ExternalLink, onClick: () => revealInExplorer(item.id) },
          { label: 'Copy file path', icon: Copy, onClick: () => copyPath(item.id) },
          { separator: true },
        ]
      : []),
    { label: 'Find similar sounds · phase 4', icon: Sparkles, disabled: true },
    { separator: true },
    {
      label: desktop ? (many ? `Move ${ids.length} files to Recycle Bin` : 'Move to Recycle Bin') : 'Move to Recycle Bin · desktop app',
      icon: Trash2,
      hint: 'Del',
      danger: true,
      disabled: !desktop,
      onClick: () => deleteItems(ids),
    },
  ];
}

export function folderMenu(node: FolderNode, opts: { pinnedLabel?: string; section?: SectionId; tileId?: string } = {}): MenuItem[] {
  const index = getLibraryIndex();
  if (!index) return [];
  const { pinnedFolders, folderTags } = getState();
  const pinned = pinnedFolders.some((p) => p.key === node.key);
  const own = folderTags[node.key] ?? [];
  const inherited = inheritedFolderTags(index, folderTags, node.key).filter((t) => !own.includes(t));
  const ids = () => folderFileIds(index, node.key);
  const tagHint = [...own, ...inherited].slice(0, 3).map((t) => '#' + t).join(' ');
  return [
    { label: `${opts.pinnedLabel ?? node.name} · ${node.total.toLocaleString()} files`, header: true },
    { label: 'Open', icon: FolderOpen, onClick: () => navigate({ kind: 'folder', root: node.root, dir: node.dir }) },
    { label: 'Add all files to crate', icon: FolderPlus, submenu: lazyCrateSubmenu(ids, node.name) },
    { label: 'Folder tags…', icon: Tag, hint: tagHint || undefined, onClick: () => editFolderTags(node) },
    { separator: true },
    pinned
      ? { label: 'Unpin from sidebar', icon: PinOff, onClick: () => unpinFolder(node.key) }
      : { label: 'Pin to sidebar', icon: Pin, onClick: () => pinFolder(node.key) },
    ...(pinned && opts.pinnedLabel !== undefined
      ? [{ label: 'Rename shortcut…', icon: Pencil, onClick: async () => { const n = await promptText('Shortcut name', opts.pinnedLabel); if (n) renamePinned(node.key, n); } }]
      : []),
    ...(opts.section && opts.tileId && !pinned ? [{ label: 'Hide from sidebar', icon: EyeOff, onClick: () => hideTile(opts.section!, opts.tileId!) }] : []),
    { label: 'Show in Explorer', icon: ExternalLink, onClick: () => revealFolder(node.root, node.dir) },
  ];
}

/** Crate submenu whose ids are only collected when an entry is clicked (folders can be big). */
function lazyCrateSubmenu(ids: () => string[], newName: string): MenuItem[] {
  const { crates } = getState();
  return [
    ...crates.map((c) => ({ label: c.name, color: c.color, hint: String(c.items.length), onClick: () => addToCrate(c.id, ids()) })),
    ...(crates.length ? [{ separator: true }] : []),
    {
      label: `New crate “${newName}”…`,
      icon: Plus,
      onClick: async () => {
        const name = await promptText('New crate from folder', newName);
        if (name) createCrate(name, ids());
      },
    },
  ];
}

export function crateMenu(c: Crate): MenuItem[] {
  return [
    { label: `${c.name} · ${c.items.length} files`, header: true },
    { label: 'Open', icon: FolderOpen, onClick: () => navigate({ kind: 'crate', id: c.id }) },
    { label: 'Rename…', icon: Pencil, onClick: async () => { const n = await promptText('Rename crate', c.name); if (n) updateCrate(c.id, { name: n }); } },
    {
      label: 'Color',
      icon: Palette,
      submenu: CRATE_COLORS.map((col) => ({ label: col === c.color ? 'current' : ' ', color: col === c.color ? undefined : col, checked: col === c.color, onClick: () => updateCrate(c.id, { color: col }) })),
    },
    { separator: true },
    {
      label: 'Delete crate',
      icon: Trash2,
      danger: true,
      onClick: () => {
        deleteCrate(c.id);
        toast(`Deleted ${c.name} (the files stay where they are)`);
      },
    },
  ];
}

export function categoryMenu(name: string, hasImage: boolean): MenuItem[] {
  const index = getLibraryIndex();
  const ids = () => index?.items.filter((i) => i.category === name).map((i) => i.id) ?? [];
  return [
    { label: name, header: true },
    { label: 'Open', icon: FolderOpen, onClick: () => navigate({ kind: 'category', name }) },
    { label: 'Add all to crate', icon: FolderPlus, submenu: lazyCrateSubmenu(ids, name) },
    { separator: true },
    { label: hasImage ? 'Change image…' : 'Set image…', icon: ImagePlus, onClick: async () => { const f = await pickImage(); if (f) setImage(`cat:${name}`, f); } },
    { label: 'Remove image', icon: ImageOff, disabled: !hasImage, onClick: () => setImage(`cat:${name}`, null) },
    { label: 'Hide from sidebar', icon: EyeOff, onClick: () => hideTile('sounds', name) },
  ];
}

export function folderLabel(key: string): string {
  const index = getLibraryIndex();
  return index ? folderPathLabel(index, key) : key;
}

export const openSettings = () => setState({ settingsOpen: true });
