import { useEffect, useState } from 'react';
import { ArrowRightToLine, ChevronDown, ChevronUp, Folder, FolderOpen, Minus, Pause, Play, Plus, Repeat, Star, Timer, Volume2, X } from 'lucide-react';
import type { LibraryItem } from '../../shared/types';
import { folderKey, type LibIndex } from '../lib/library';
import { useAnalysis, usePlayback, engine } from '../lib/audio';
import { capitalize, fmtBpm, fmtDuration, fmtSize } from '../lib/format';
import { kindOf, loadIntoAbleton, playItem, refreshPlayback, tempoRatio, togglePlay } from '../lib/player';
import { revealInExplorer } from '../lib/api';
import { camelotLabel, parseKeyLabel } from '../lib/keys';
import { folderTagSources } from '../lib/query';
import { crateSubmenu, editFolderTags, folderMenu, sampleMenu } from '../lib/menus';
import { addTag, navigate, openMenu, removeTag, setSettings, setState, toggleFavorite, useStore } from '../state/store';
import { Waveform } from './Waveforms';
import { FolderCrumbs } from './ViewHeader';
import { formatBadge, TYPE_ICONS } from './icons';

function Toggle({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title: string }) {
  return (
    <button className={'toggle' + (on ? ' on' : '')} onClick={onClick} title={title} aria-pressed={on}>
      {children}
    </button>
  );
}

function TagEditor({ item, index }: { item: LibraryItem; index: LibIndex }) {
  const [value, setValue] = useState('');
  const userTags = useStore((s) => s.userTags[item.id]);
  const folderTags = useStore((s) => s.folderTags);
  const user = userTags ?? [];
  const fromFolders = folderTagSources(index, folderTags, folderKey(item.root, item.dir)).filter((f) => !item.tags.includes(f.tag) && !user.includes(f.tag));
  return (
    <div className="tag-editor">
      <input
        value={value}
        placeholder="add tag + Enter..."
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && value.trim()) {
            addTag(item.id, value);
            setValue('');
          }
        }}
        aria-label="Add tag"
      />
      {fromFolders.map((f) => (
        <button
          key={'f' + f.tag}
          className="chip folder"
          title={`from folder ${f.from} – right-click to edit`}
          onContextMenu={(e) => {
            const node = index.folders.get(f.key);
            if (node) openMenu(e, folderMenu(node));
          }}
          onClick={() => {
            const node = index.folders.get(f.key);
            if (node) editFolderTags(node);
          }}
        >
          <Folder size={10} />#{capitalize(f.tag)}
        </button>
      ))}
      {item.tags.map((t) => (
        <span key={'a' + t} className="chip auto" title="from file name">#{capitalize(t)}</span>
      ))}
      {user.filter((t) => !item.tags.includes(t)).map((t) => (
        <span key={'u' + t} className="chip">
          #{capitalize(t)}
          <button onClick={() => removeTag(item.id, t)} aria-label={`Remove tag ${t}`}><X size={10} /></button>
        </span>
      ))}
    </div>
  );
}

function CrateChips({ item }: { item: LibraryItem }) {
  const crates = useStore((s) => s.crates);
  const mine = crates.filter((c) => c.items.includes(item.id));
  return (
    <div className="crate-chips">
      {mine.map((c) => (
        <button key={c.id} className="chip crate" onClick={() => navigate({ kind: 'crate', id: c.id })} title={`Open ${c.name}`}>
          <span className="dot" style={{ background: c.color }} />
          {c.name}
        </button>
      ))}
      <button className="chip add" onClick={(e) => openMenu(e, [{ label: 'Crates', header: true }, ...crateSubmenu([item.id])])}>
        <Plus size={11} /> crate
      </button>
    </div>
  );
}

export function DetailPanel({ index }: { index: LibIndex }) {
  const focused = useStore((s) => s.focused);
  const open = useStore((s) => s.detailOpen);
  const transpose = useStore((s) => s.transpose);
  const loopOverride = useStore((s) => s.loopOverride);
  const settings = useStore((s) => s.settings);
  const fav = useStore((s) => (focused ? s.favorites.includes(focused) : false));
  const playing = usePlayback();
  const pausedId = useStore((s) => s.paused?.id ?? null);
  const item = focused ? index.byId.get(focused) : undefined;
  const a = useAnalysis(item?.id ?? null);

  // Apply knob changes to the voice that is already playing.
  useEffect(() => refreshPlayback(index.byId), [transpose, loopOverride, settings.normalize, settings.syncTempo, settings.projectBpm, settings.loopLoops, index]);

  if (!item) {
    return <section className="detail empty-detail">Click a sample to hear it. Right-click for more.</section>;
  }

  const isPlaying = playing?.id === item.id;
  const pausedHere = pausedId === item.id;
  const kind = kindOf(item);
  const loopOn = loopOverride ?? (settings.loopLoops && kind === 'loop');
  const ratio = tempoRatio(item);
  const key = parseKeyLabel(item.key);
  const TypeIcon = TYPE_ICONS[item.type];
  const analysis = a && a !== 'error' ? a : null;
  const meta = [
    item.format,
    analysis ? (analysis.channels === 1 ? 'mono' : 'stereo') : null,
    analysis ? fmtDuration(analysis.duration) : null,
    fmtSize(item.size),
    kind === 'loop' ? 'loop' : kind === 'oneshot' ? 'one-shot' : null,
  ].filter(Boolean);

  return (
    <section className={'detail' + (open ? '' : ' collapsed')} onContextMenu={(e) => {
      if ((e.target as HTMLElement).closest('input, .chip, .crumbs')) return;
      openMenu(e, sampleMenu(item, [item.id], null));
    }}>
      <div className="detail-head">
        <div className="detail-title">
          <h2 title={item.name}>{item.name}</h2>
          <button className={'icon-btn star' + (fav ? ' on' : '')} onClick={() => toggleFavorite(item.id)} aria-label="Favorite">
            <Star size={14} fill={fav ? 'currentColor' : 'none'} />
          </button>
          <button className="icon-btn" onClick={() => setState((s) => ({ detailOpen: !s.detailOpen }))} aria-label={open ? 'Collapse' : 'Expand'}>
            {open ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        </div>
        {open && (
          <div className="detail-meta">
            <span className="meta-type">{meta.join(' · ')}</span>
            {item.bpm && <span className="pill">{fmtBpm(item.bpm)} bpm</span>}
            {key && <span className="pill" title={`Camelot ${camelotLabel(key)}`}>{item.key} · {camelotLabel(key)}</span>}
          </div>
        )}
      </div>

      {open && (
        <>
          <FolderCrumbs index={index} root={item.root} dir={item.dir} />
          {item.type === 'audio' ? (
            <Waveform
              item={item}
              color={settings.waveColor ?? settings.accent}
              bpm={kind === 'loop' ? item.bpm : null}
              onSeek={(f) => playItem(item, f * (analysis?.duration ?? 0))}
            />
          ) : (
            <div className="preset-card">
              <TypeIcon size={22} />
              <div>
                <div className="preset-kind">{formatBadge(item.format, item.ext) ?? item.format} · {item.format}</div>
                <div className="preset-hint">
                  {item.type === 'preset' ? 'Sound preview for presets comes in phase 5.' : 'Drag into Live to use it.'}
                </div>
              </div>
            </div>
          )}

          <div className="controls">
            <button
              className="play-btn"
              onClick={() => togglePlay(item)}
              disabled={item.type !== 'audio'}
              aria-label={isPlaying ? 'Pause' : pausedHere ? 'Continue' : 'Play'}
              title={isPlaying ? 'Pause (Space) · Esc stops' : pausedHere ? 'Continue (Space)' : 'Play (Space)'}
            >
              {isPlaying ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
            </button>
            <Toggle on={loopOn} onClick={() => setState({ loopOverride: !loopOn })} title="Loop playback">
              <Repeat size={13} />
            </Toggle>
            <div className="stepper" title="Transpose preview (← →)">
              <button onClick={() => setState((s) => ({ transpose: Math.max(-24, s.transpose - 1) }))} aria-label="Transpose down"><Minus size={11} /></button>
              <button className="stepper-val" onClick={() => setState({ transpose: 0 })} title="Reset">{transpose > 0 ? '+' : ''}{transpose} st</button>
              <button onClick={() => setState((s) => ({ transpose: Math.min(24, s.transpose + 1) }))} aria-label="Transpose up"><Plus size={11} /></button>
            </div>
            <Toggle on={settings.syncTempo} onClick={() => setSettings({ syncTempo: !settings.syncTempo })} title={`Play loops at project tempo (${settings.projectBpm} bpm)`}>
              <Timer size={13} /> sync{settings.syncTempo && ratio !== 1 ? ` ×${ratio.toFixed(2)}` : ''}
            </Toggle>
            <Toggle on={settings.normalize} onClick={() => setSettings({ normalize: !settings.normalize })} title="Match loudness between samples">
              <Volume2 size={13} /> norm
            </Toggle>
            <span className="spacer" />
            <button className="icon-btn" onClick={() => revealInExplorer(item.id)} title="Show in Explorer" aria-label="Show in Explorer">
              <FolderOpen size={14} />
            </button>
            <button className="btn primary" onClick={() => loadIntoAbleton(item)} title="Enter">
              <ArrowRightToLine size={13} /> load into Ableton
            </button>
          </div>

          <div className="detail-foot">
            <TagEditor item={item} index={index} />
            <CrateChips item={item} />
          </div>
        </>
      )}
    </section>
  );
}
