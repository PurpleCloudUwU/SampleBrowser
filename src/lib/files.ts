import { apiFetch } from './api';
import { engine } from './audio';
import { desktop } from './desktop';
import { getLibraryIndex, removeFromLibrary } from './library';
import { currentOrder } from './query';
import { confirmDialog, getState, purgeIds, selectItem, setSettings, toast } from '../state/store';

/**
 * Move files to the Windows Recycle Bin. Asks first (unless switched off), then removes them from
 * the list, crates, favorites and tags. Restoring works through the Recycle Bin.
 */
export async function deleteItems(ids: string[]): Promise<void> {
  const index = getLibraryIndex();
  if (!ids.length || !index) return;
  if (!desktop) {
    toast('Deleting files works in the desktop app (npm run app)');
    return;
  }
  const first = index.byId.get(ids[0]);
  const label = ids.length === 1 ? `“${first?.name ?? 'this file'}”` : `${ids.length} files`;

  if (getState().settings.confirmDelete) {
    const r = await confirmDialog({
      title: `Move ${label} to the Recycle Bin?`,
      message: 'You can restore them from the Windows Recycle Bin. They are also removed from your crates and favorites.',
      confirmLabel: 'Move to Recycle Bin',
      danger: true,
      allowSkip: true,
    });
    if (!r.ok) return;
    if (r.dontAsk) setSettings({ confirmDelete: false });
  }

  // Keep the cursor near where it was: focus the next row that survives.
  const gone = new Set(ids);
  const pos = currentOrder.findIndex((id) => gone.has(id));
  const next = currentOrder.slice(pos).find((id) => !gone.has(id)) ?? currentOrder.slice(0, pos).reverse().find((id) => !gone.has(id));

  if (engine.playing && gone.has(engine.playing.id)) engine.stop();

  const { trashed, failed } = await desktop.trash(ids);
  if (trashed.length) {
    await apiFetch('/api/forget', { method: 'POST', body: JSON.stringify(trashed) }).catch(() => {});
    removeFromLibrary(trashed);
    purgeIds(trashed);
    if (next && !failed.length) selectItem(next, {}, currentOrder);
  }
  if (failed.length) {
    toast(`${failed.length} file(s) could not be deleted: ${failed[0].error}`);
  } else {
    toast(trashed.length === 1 ? `Moved ${first?.name ?? 'file'} to the Recycle Bin` : `Moved ${trashed.length} files to the Recycle Bin`);
  }
}
