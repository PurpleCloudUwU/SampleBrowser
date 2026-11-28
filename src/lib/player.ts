import type { Kind, LibraryItem } from '../../shared/types';
import { engine, type Analysis, type PlayOptions } from './audio';
import { getState, pushRecent, setState, toast } from '../state/store';
import { getLibraryIndex } from './library';
import { loadIntoLive } from './live';

/** Kind from the file name, or from the decoded length when the name says nothing. */
export function kindOf(item: LibraryItem): Kind | null {
  if (item.kind) return item.kind;
  if (item.type !== 'audio') return null;
  const d = durationOf(item);
  if (d == null) return null;
  return d >= 2.5 ? 'loop' : 'oneshot';
}

/** Length from the file header, or from the decoded audio once it was played/drawn. */
export function durationOf(item: LibraryItem): number | null {
  if (item.duration != null) return item.duration;
  const a = engine.analysis(item.id);
  return a && a !== 'error' ? a.duration : null;
}

export function tempoRatio(item: LibraryItem): number {
  const s = getState().settings;
  if (!s.syncTempo || !item.bpm || kindOf(item) !== 'loop') return 1;
  return s.projectBpm / item.bpm;
}

function optionsFor(item: LibraryItem, a: Analysis | undefined): PlayOptions {
  const s = getState();
  const loop = s.loopOverride ?? (s.settings.loopLoops && kindOf(item) === 'loop');
  const rate = Math.pow(2, s.transpose / 12) * tempoRatio(item);
  let gain = 1;
  if (s.settings.normalize && a && a.rms > 0) {
    gain = Math.min(0.1 / a.rms, 0.95 / Math.max(a.peak, 1e-4), 4);
    gain = Math.max(gain, 0.2);
  }
  return { loop, rate, gain };
}

export function playItem(item: LibraryItem, offset = 0) {
  if (item.type !== 'audio') {
    toast(`${item.format} files can't be previewed yet`);
    return;
  }
  if (getState().paused) setState({ paused: null });
  engine.play(item.id, offset, (a) => optionsFor(item, a)).catch(() => toast('Could not play this file'));
  pushRecent(item.id);
}

/** Stop and remember the position, so play / Space continues from there. */
export function pausePlayback() {
  const p = engine.playing;
  if (!p) {
    engine.stop(); // cancels a preview that is still loading, so it cannot start in the background
    return;
  }
  const pos = engine.position() ?? 0;
  engine.stop();
  setState({ paused: { id: p.id, pos } });
}

/** Stop and forget the position. */
export function stopPlayback() {
  engine.stop();
  if (getState().paused) setState({ paused: null });
}

/** Re-apply transpose / loop / sync / normalize to the voice that is playing right now. */
export function refreshPlayback(byId: Map<string, LibraryItem>) {
  const p = engine.playing;
  if (!p) return;
  const item = byId.get(p.id);
  if (!item) return;
  const a = engine.analysis(item.id);
  engine.update(optionsFor(item, a === 'error' ? undefined : a));
}

/** Space / play button: pause while playing, continue where it was paused, else start. */
export function togglePlay(item: LibraryItem | undefined) {
  if (!item) return;
  if (engine.playing?.id === item.id) return pausePlayback();
  const paused = getState().paused;
  playItem(item, paused?.id === item.id ? paused.pos : 0);
}

/** Load the selection (or just this item) into Live: one new MIDI track with a Simpler per file. */
export function loadIntoAbleton(item: LibraryItem | undefined) {
  if (!item) return;
  const s = getState();
  const ids = s.selected.includes(item.id) ? s.selected : [item.id];
  const index = getLibraryIndex();
  const names = new Map(ids.map((id) => [id, index?.byId.get(id)?.name ?? id]));
  loadIntoLive(ids, names).catch((e) => toast(`Could not load into Live: ${e}`));
}
