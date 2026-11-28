import { useState } from 'react';
import { Hash } from 'lucide-react';
import { KEY_NAMES } from '../lib/keys';
import { useLive } from '../lib/live';
import { desktop } from '../lib/desktop';
import { setSettings, useStore } from '../state/store';
import { Popover } from './Overlays';
import { version } from '../../package.json';

/** `tags` are the folder tags of the current folder (or of the selected sample's folder). */
export function StatusBar({ label, tags, onTagClick }: { label: string; tags: string[]; onTagClick?: () => void }) {
  const bpm = useStore((s) => s.settings.projectBpm);
  const key = useStore((s) => s.settings.projectKey);
  const live = useLive();
  const [editing, setEditing] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const fromLive = live.connected;

  const liveTitle = fromLive
    ? `Connected to Ableton Live${live.playing ? ' · playing' : ''}. Tempo and key follow your set.`
    : desktop?.live
      ? 'Not connected. In Live: Preferences > Link, Tempo & MIDI > Control Surface: SampleBrowser'
      : 'Ableton connection works in the desktop app';

  return (
    <footer className="statusbar">
      <div className="anchor">
        <button className={'live' + (fromLive ? ' on' : '') + (live.playing ? ' playing' : '')} title={liveTitle} onClick={() => setHelpOpen((o) => !o)}>
          <span className="live-dot" /> live
        </button>
        <Popover open={helpOpen} onClose={() => setHelpOpen(false)} up width={290}>
          {fromLive ? (
            <>
              <div className="pop-title">connected to Ableton Live</div>
              <p className="pop-text">Tempo and key follow your set. Double-click or Enter loads samples and plugins into Live.</p>
            </>
          ) : desktop?.live ? (
            <>
              <div className="pop-title">connect Ableton Live (once)</div>
              <ol className="pop-steps">
                <li>In Live: <b>Options → Settings</b> (Ctrl+,)</li>
                <li>Tab <b>Link, Tempo &amp; MIDI</b></li>
                <li>Under <b>MIDI</b>, first row, column <b>Control Surface</b>: pick <b>SampleBrowser</b></li>
                <li>Leave Input and Output on <b>None</b></li>
              </ol>
              <p className="pop-text dim">Not the “Sample Editor” setting under File &amp; Folder – that one is unrelated.</p>
            </>
          ) : (
            <p className="pop-text">The Ableton connection works in the desktop app.</p>
          )}
        </Popover>
      </div>
      {editing && !fromLive ? (
        <input
          className="bpm-edit"
          type="number"
          autoFocus
          defaultValue={bpm}
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (v >= 20 && v <= 999) setSettings({ projectBpm: v });
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setEditing(false);
          }}
          aria-label="Project tempo"
        />
      ) : (
        <button
          className={'status-btn' + (fromLive ? ' from-live' : '')}
          onClick={() => !fromLive && setEditing(true)}
          title={fromLive ? 'Tempo from your Live set' : 'Project tempo – click to edit'}
        >
          {bpm.toFixed(2)} <span className="dim">bpm</span>
        </button>
      )}
      {fromLive ? (
        <span className="status-key from-live" title={key ? 'Key from your Live set' : 'Your Live set has no scale set (Scale switch off)'}>
          {key ? `${key.replace('m', '')} ${key.endsWith('m') ? 'minor' : 'major'}` : 'no key'}
        </span>
      ) : (
        <select className="status-select" value={key ?? ''} onChange={(e) => setSettings({ projectKey: e.target.value || null })} aria-label="Project key" title="Project key">
          <option value="">no key</option>
          {KEY_NAMES.map((k) => (
            <option key={k} value={k}>{k} major</option>
          ))}
          {KEY_NAMES.map((k) => (
            <option key={k + 'm'} value={k + 'm'}>{k} minor</option>
          ))}
        </select>
      )}
      <span className="spacer" />
      {tags.length ? (
        tags.slice(0, 2).map((t) => (
          <button key={t} className="status-tag" onClick={onTagClick} title="Folder tag – click to edit">
            <Hash size={11} />
            {t}
          </button>
        ))
      ) : (
        <span className="status-tag muted" title="Current view">
          <Hash size={11} />
          {label}
        </span>
      )}
      <span className="version">v{version.replace(/\.0$/, '')}</span>
    </footer>
  );
}
