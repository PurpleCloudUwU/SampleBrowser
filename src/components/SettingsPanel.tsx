import { useEffect, useState } from 'react';
import { ImagePlus, Pencil, Plus, RefreshCw, RotateCcw, Trash2, Wand2, X } from 'lucide-react';
import { pickImage, useImages } from '../lib/images';
import { loadLibrary, useLibrary, folderKey } from '../lib/library';
import { applyAutoColors, applyTheme, BUILTIN_THEMES, deleteTheme, ensurePalette, saveCurrentTheme, setBackground } from '../lib/theme';
import { asAccent } from '../lib/palette';
import { desktop, type VstStatus } from '../lib/desktop';
import { useVstStatus, vstAvailable } from '../lib/vst';
import {
  ACCENTS, DEFAULT_LOOK, DEFAULT_SETTINGS, openMenu, promptText, setSettings, setState, updateTheme, useStore,
  type Settings, type ThemePreset,
} from '../state/store';

function Slider({ label, value, min, max, step, onChange, fmt, disabled }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string; disabled?: boolean }) {
  return (
    <label className={'set-row' + (disabled ? ' disabled' : '')}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      <em>{fmt ? fmt(value) : value}</em>
    </label>
  );
}

function Switch({ label, checked, onChange, hint, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) {
  return (
    <label className={'set-row switch-row' + (disabled ? ' disabled' : '')}>
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** A row of colour choices: fixed swatches, colours from the image, and a custom picker. */
function ColorRow({ label, value, onChange, base, palette, allowNone, noneLabel }: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  base: string[];
  palette: string[];
  allowNone?: boolean;
  noneLabel?: string;
}) {
  return (
    <div className="set-block">
      <div className="set-label">{label}</div>
      <div className="swatches">
        {allowNone && (
          <button className={'swatch none' + (value === null ? ' on' : '')} onClick={() => onChange(null)} title={noneLabel}>
            <span>{noneLabel}</span>
          </button>
        )}
        {base.map((c) => (
          <button key={c} className={'swatch' + (value === c ? ' on' : '')} style={{ background: c }} onClick={() => onChange(c)} aria-label={c} />
        ))}
        {palette.length > 0 && <span className="swatch-sep" title="from your image" />}
        {palette.map((c) => (
          <button key={'p' + c} className={'swatch from-image' + (value === c ? ' on' : '')} style={{ background: c }} onClick={() => onChange(c)} title="from your image" aria-label={`Image color ${c}`} />
        ))}
        <label className="swatch custom" title="Custom color">
          <input type="color" value={value ?? '#888888'} onChange={(e) => onChange(e.target.value)} aria-label={`Custom ${label}`} />
        </label>
      </div>
    </div>
  );
}

function ThemeCard({ t, image, onApply }: { t: ThemePreset; image?: string; onApply: () => void }) {
  const tint = t.look.tint ?? '#0f0d16';
  return (
    <button
      className="theme-card"
      onClick={onApply}
      onContextMenu={
        t.builtin
          ? undefined
          : (e) =>
              openMenu(e, [
                { label: t.name, header: true },
                { label: 'Apply', onClick: onApply },
                { label: 'Rename…', icon: Pencil, onClick: async () => { const n = await promptText('Rename theme', t.name); if (n) updateTheme(t.id, { name: n }); } },
                { label: 'Delete theme', icon: Trash2, danger: true, onClick: () => deleteTheme(t) },
              ])
      }
      title={t.builtin ? `${t.name} – colors only, keeps your image` : `${t.name} – right-click to rename or delete`}
    >
      <span
        className="theme-preview"
        style={{
          backgroundImage: image ? `url(${image})` : undefined,
          background: image ? undefined : `linear-gradient(135deg, color-mix(in oklab, ${tint} 60%, #0b0a10), #0b0a10)`,
        }}
      >
        <span className="theme-dot" style={{ background: t.look.accent }} />
        {t.look.waveColor && <span className="theme-dot small" style={{ background: t.look.waveColor }} />}
      </span>
      <span className="theme-name">{t.name}</span>
    </button>
  );
}

function LookTab() {
  const s = useStore((st) => st.settings);
  const themes = useStore((st) => st.themes);
  const images = useImages();
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const col = (k: keyof Settings['columns'], v: boolean) => setSettings({ columns: { ...s.columns, [k]: v } });
  const hasBg = !!images.bg;
  const imagePalette = s.palette.map(asAccent).filter((c, i, a) => a.indexOf(c) === i);

  useEffect(() => {
    ensurePalette(images.bg).catch(() => {});
  }, [images.bg]);

  return (
    <>
      <h3>themes</h3>
      <div className="theme-grid">
        {BUILTIN_THEMES.map((t) => (
          <ThemeCard key={t.id} t={t} onApply={() => applyTheme(t)} />
        ))}
        {themes.map((t) => (
          <ThemeCard key={t.id} t={t} image={images[`theme:${t.id}`]} onApply={() => applyTheme(t)} />
        ))}
        <button
          className="theme-card add"
          onClick={async () => {
            const name = await promptText('Save current look as theme', '', 'e.g. night session');
            if (name) saveCurrentTheme(name);
          }}
        >
          <span className="theme-preview"><Plus size={16} /></span>
          <span className="theme-name">save current</span>
        </button>
      </div>

      <h3>background image</h3>
      <div className="bg-pick">
        {hasBg && <span className="bg-thumb" style={{ backgroundImage: `url(${images.bg})` }} />}
        <button className="btn" onClick={async () => { const f = await pickImage(); if (f) setBackground(f); }}>
          <ImagePlus size={13} /> {hasBg ? 'change image' : 'choose image'}
        </button>
        {hasBg && (
          <button className="icon-btn" onClick={() => setBackground(null)} aria-label="Remove background image" title="Remove image">
            <Trash2 size={13} />
          </button>
        )}
      </div>
      {s.palette.length > 0 && (
        <div className="palette-row">
          {s.palette.map((c) => (
            <span key={c} className="palette-chip" style={{ background: c }} title={c} />
          ))}
          <button className="btn" onClick={applyAutoColors}>
            <Wand2 size={13} /> use image colors
          </button>
        </div>
      )}
      <Slider label="strength" value={s.bgOpacity} min={0} max={1} step={0.01} onChange={(v) => setSettings({ bgOpacity: v })} fmt={pct} disabled={!hasBg} />
      <Slider label="blur" value={s.bgBlur} min={0} max={40} step={1} onChange={(v) => setSettings({ bgBlur: v })} fmt={(v) => `${v}px`} disabled={!hasBg} />
      <Slider label="brightness" value={s.bgBrightness} min={0.2} max={1.6} step={0.01} onChange={(v) => setSettings({ bgBrightness: v })} fmt={pct} disabled={!hasBg} />
      <Slider label="saturation" value={s.bgSaturation} min={0} max={2} step={0.01} onChange={(v) => setSettings({ bgSaturation: v })} fmt={pct} disabled={!hasBg} />
      <Slider label="zoom" value={s.bgZoom} min={1} max={2.5} step={0.01} onChange={(v) => setSettings({ bgZoom: v })} fmt={(v) => `${v.toFixed(2)}×`} disabled={!hasBg} />
      <Slider label="position ←→" value={s.bgPosX} min={0} max={100} step={1} onChange={(v) => setSettings({ bgPosX: v })} fmt={(v) => `${v}%`} disabled={!hasBg} />
      <Slider label="position ↑↓" value={s.bgPosY} min={0} max={100} step={1} onChange={(v) => setSettings({ bgPosY: v })} fmt={(v) => `${v}%`} disabled={!hasBg} />

      <h3>colors</h3>
      <ColorRow label="accent" value={s.accent} onChange={(v) => v && setSettings({ accent: v })} base={ACCENTS} palette={imagePalette} />
      <ColorRow label="waveform" value={s.waveColor} onChange={(v) => setSettings({ waveColor: v })} base={['#ff7cc0', '#8fd8ff', '#ffffff']} palette={imagePalette} allowNone noneLabel="accent" />
      <ColorRow label="panel tint" value={s.tint} onChange={(v) => setSettings({ tint: v })} base={[]} palette={s.palette} allowNone noneLabel="none" />
      <Slider label="tint strength" value={s.tintAmount} min={0} max={0.5} step={0.01} onChange={(v) => setSettings({ tintAmount: v })} fmt={pct} disabled={!s.tint} />

      <h3>panels</h3>
      <Slider label="opacity" value={s.panelAlpha} min={0.2} max={1} step={0.01} onChange={(v) => setSettings({ panelAlpha: v })} fmt={pct} />
      <Slider label="glass blur" value={s.panelBlur} min={0} max={40} step={1} onChange={(v) => setSettings({ panelBlur: v })} fmt={(v) => `${v}px`} />

      <h3>list</h3>
      <div className="set-row">
        <span>row height</span>
        <div className="segmented">
          {(['compact', 'normal'] as const).map((d) => (
            <button key={d} className={s.density === d ? 'on' : ''} onClick={() => setSettings({ density: d })}>{d}</button>
          ))}
        </div>
      </div>
      <Switch label="waveform in every row" checked={s.rowWaveforms} onChange={(v) => setSettings({ rowWaveforms: v })} />
      <div className="col-toggles">
        {(['type', 'tags', 'bpm', 'key', 'length'] as const).map((k) => (
          <label key={k} className="check-row">
            <input type="checkbox" checked={s.columns[k]} onChange={(e) => col(k, e.target.checked)} />
            {k}
          </label>
        ))}
      </div>

      <h3>reset</h3>
      <button className="btn" onClick={() => setSettings({ ...DEFAULT_LOOK, palette: s.palette })}>
        <RotateCcw size={13} /> reset look (keeps image)
      </button>
    </>
  );
}

const VST_LABEL: Record<VstStatus['state'], string> = { stopped: 'off', starting: 'starting…', running: 'sending', error: 'error' };

/** Send the preview through a VST3 plugin, e.g. the MiniMeters Audio-Server. Desktop app only. */
function PluginSection() {
  const on = useStore((st) => st.settings.vstSend);
  const savedPath = useStore((st) => st.settings.vstPath);
  const status = useVstStatus();
  const [draft, setDraft] = useState(savedPath);
  useEffect(() => setDraft(savedPath), [savedPath]);
  const commit = () => draft.trim() !== savedPath && setSettings({ vstPath: draft.trim() });

  return (
    <>
      <h3>send to plugin</h3>
      <Switch label="send preview to a VST3 plugin" hint="e.g. MiniMeters Audio-Server · original level 1:1, volume fader and loudness match don’t apply" checked={on} onChange={(v) => setSettings({ vstSend: v })} />
      <label className="set-block">
        <span className="set-label">plugin file (.vst3)</span>
        <input
          className="text-input"
          value={draft}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </label>
      <div className={`vst-status ${status.state}`}>
        <span className="vst-dot" />
        <span>{VST_LABEL[status.state]}</span>
        {status.detail && <em title={status.detail}>{status.detail}</em>}
      </div>
    </>
  );
}

function PlaybackTab() {
  const s = useStore((st) => st.settings);
  return (
    <>
      <h3>playback</h3>
      <Switch label="match loudness" hint="evens out quiet and loud samples" checked={s.normalize} onChange={(v) => setSettings({ normalize: v })} />
      <Switch label="loop loops" hint="one-shots play once" checked={s.loopLoops} onChange={(v) => setSettings({ loopLoops: v })} />
      <Switch label="arrow keys play" hint="↑ ↓ start the sample right away" checked={s.autoplayArrows} onChange={(v) => setSettings({ autoplayArrows: v })} />
      <Switch label="pause when window loses focus" hint="e.g. when you click into Ableton · Space continues" checked={s.pauseOnBlur} onChange={(v) => setSettings({ pauseOnBlur: v })} />
      <Switch label="preview through Ableton" hint="needs the Live bridge · phase 3" checked={false} disabled onChange={() => {}} />
      {vstAvailable() && <PluginSection />}
      <h3>reset</h3>
      <button
        className="btn"
        onClick={() =>
          setSettings({ normalize: DEFAULT_SETTINGS.normalize, loopLoops: DEFAULT_SETTINGS.loopLoops, autoplayArrows: DEFAULT_SETTINGS.autoplayArrows })
        }
      >
        <RotateCcw size={13} /> reset playback
      </button>
    </>
  );
}

function LibraryTab() {
  const lib = useLibrary();
  const onTop = useStore((st) => st.settings.alwaysOnTop);
  const confirmDelete = useStore((st) => st.settings.confirmDelete);
  const [dataDir, setDataDir] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/info').then((r) => r.json()).then((i) => setDataDir(i.dataDir)).catch(() => {});
  }, []);
  return (
    <>
      {desktop && (
        <>
          <h3>window</h3>
          <Switch label="always on top" hint="stays above Ableton, even in fullscreen" checked={onTop} onChange={(v) => setSettings({ alwaysOnTop: v })} />
          <Switch label="ask before deleting" hint="files go to the Recycle Bin either way" checked={confirmDelete} onChange={(v) => setSettings({ confirmDelete: v })} />
        </>
      )}
      <h3>folders</h3>
      {lib.index?.payload.roots.map((r) => (
        <div key={r.id} className="root-row">
          <b>{r.label}</b>
          <span className="root-path" title={r.path}>{r.path}</span>
          <em>{r.exists ? (lib.index!.folders.get(folderKey(r.id, ''))?.total ?? 0).toLocaleString() : 'missing'}</em>
        </div>
      ))}
      <p className="set-hint">Add or remove folders in <code>library.config.json</code>, then rescan. Right-click any folder to pin it to the sidebar.</p>
      <button className="btn" onClick={() => loadLibrary(true)} disabled={lib.rescanning}>
        <RefreshCw size={13} className={lib.rescanning ? 'spin' : ''} /> {lib.rescanning ? 'scanning…' : 'rescan library'}
      </button>
      {lib.index && <p className="set-hint">Last scan: {lib.index.items.length.toLocaleString()} files in {(lib.index.payload.scanMs / 1000).toFixed(1)}s</p>}
      <h3>your data</h3>
      <p className="set-hint">
        Crates, tags, themes and images are saved in <code>{dataDir ?? '…'}</code>. Copy that folder to back them up.
      </p>
    </>
  );
}

export function SettingsPanel() {
  const tab = useStore((s) => s.settingsTab);
  return (
    <aside className="settings" aria-label="Settings">
      <div className="settings-head">
        <h2>settings</h2>
        <div className="segmented tabs">
          {(['look', 'playback', 'library'] as const).map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setState({ settingsTab: t })}>{t}</button>
          ))}
        </div>
        <button className="icon-btn" onClick={() => setState({ settingsOpen: false })} aria-label="Close settings">
          <X size={16} />
        </button>
      </div>
      <div className="settings-body">
        {tab === 'look' && <LookTab />}
        {tab === 'playback' && <PlaybackTab />}
        {tab === 'library' && <LibraryTab />}
      </div>
    </aside>
  );
}
