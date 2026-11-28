import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Minus, PanelLeft, Pin, RotateCcw, Search, Settings2, Square, Volume1, Volume2, VolumeX, X } from 'lucide-react';
import { goHistory, openMenu, setSettings, setState, toast, useStore } from '../state/store';
import { desktop } from '../lib/desktop';
import { Logo } from './icons';
import { Popover } from './Overlays';
import { Fader } from './Fader';

/** `?wc` in the browser tab shows the window buttons too, to check the layout. */
const winApi = desktop?.window; // missing if an older desktop shell is still running
const showWindowControls = !!winApi || new URLSearchParams(location.search).has('wc');

/** Minimize / maximize / close for the frameless desktop window. */
function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!winApi) return;
    winApi.isMaximized().then(setMaximized);
    return winApi.onMaximized(setMaximized);
  }, []);
  return (
    <div className="win-controls">
      {(winApi?.dockLeft || !winApi) && (
        <button
          className="win-btn dock"
          onClick={() => winApi?.dockLeft?.()}
          onContextMenu={(e) =>
            openMenu(e, [
              { label: 'Dock position', header: true },
              {
                label: 'Use current position',
                icon: Pin,
                disabled: !winApi?.setDock,
                onClick: async () => {
                  const b = await winApi?.setDock?.();
                  if (b) toast(`Dock position saved: ${b.width} × ${b.height}`);
                },
              },
              {
                label: 'Reset to left edge of main monitor',
                icon: RotateCcw,
                disabled: !winApi?.resetDock,
                onClick: async () => {
                  await winApi?.resetDock?.();
                  toast('Dock position reset');
                },
              },
            ])
          }
          aria-label="Dock window"
          title="Dock window (right-click to change the position)"
        >
          <PanelLeft size={15} />
        </button>
      )}
      <button className="win-btn" onClick={() => winApi?.minimize()} aria-label="Minimize" title="Minimize">
        <Minus size={15} />
      </button>
      <button
        className="win-btn"
        onClick={() => winApi?.toggleMaximize()}
        aria-label={maximized ? 'Restore' : 'Maximize'}
        title={maximized ? 'Restore' : 'Maximize'}
      >
        {maximized ? <Copy size={12} /> : <Square size={11} />}
      </button>
      <button className="win-btn close" onClick={() => winApi?.close()} aria-label="Close" title="Close">
        <X size={16} />
      </button>
    </div>
  );
}

export function TopBar({ viewLabel }: { viewLabel: string }) {
  const query = useStore((s) => s.query);
  const canBack = useStore((s) => s.histIndex > 0);
  const canFwd = useStore((s) => s.histIndex < s.history.length - 1);
  const volume = useStore((s) => s.settings.volume);
  const [volOpen, setVolOpen] = useState(false);
  const VolIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <header
      className={'topbar' + (showWindowControls ? ' titlebar' : '')}
      onDoubleClick={(e) => {
        // Windows maximizes on double-click of the drag area by itself; this covers the logo.
        if (winApi && (e.target as HTMLElement).closest('.topbar-logo')) winApi.toggleMaximize();
      }}
    >
      <button className="icon-btn" disabled={!canBack} onClick={() => goHistory(-1)} aria-label="Back">
        <ChevronLeft size={16} />
      </button>
      <button className="icon-btn" disabled={!canFwd} onClick={() => goHistory(1)} aria-label="Forward">
        <ChevronRight size={16} />
      </button>
      <span className="topbar-logo" title="Sample Browser">
        <Logo />
      </span>
      <label className="search">
        <Search size={14} className="search-icon" />
        <input
          id="search"
          value={query}
          placeholder="search"
          aria-label={`Search ${viewLabel.toLowerCase()}`}
          onChange={(e) => setState({ query: e.target.value })}
          spellCheck={false}
          autoComplete="off"
        />
        {query && (
          <button className="search-clear" onClick={() => setState({ query: '' })} aria-label="Clear search">
            <X size={13} />
          </button>
        )}
      </label>
      <span className="drag-space" aria-hidden="true" />
      <div className="anchor">
        <button className="icon-btn" onClick={() => setVolOpen((o) => !o)} aria-label="Preview volume">
          <VolIcon size={16} />
        </button>
        <Popover open={volOpen} onClose={() => setVolOpen(false)} align="right" width={92}>
          <div className="pop-title center">volume</div>
          <div className="pop-fader">
            <Fader value={volume} onChange={(v) => setSettings({ volume: v })} height={130} />
          </div>
        </Popover>
      </div>
      <button className="icon-btn" onClick={() => setState((s) => ({ settingsOpen: !s.settingsOpen }))} aria-label="Settings">
        <Settings2 size={16} />
      </button>
      {showWindowControls && <WindowControls />}
    </header>
  );
}
