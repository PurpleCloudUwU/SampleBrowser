import { useState } from 'react';
import { Bookmark, ChevronDown, X } from 'lucide-react';
import type { FileType } from '../../shared/types';
import { activeFilterCount } from '../lib/query';
import { camelotLabel, KEY_NAMES, parseKeyLabel } from '../lib/keys';
import { capitalize } from '../lib/format';
import { EMPTY_FILTERS, promptText, saveSearch, setFilters, setState, useStore } from '../state/store';
import { Popover } from './Overlays';

type Open = 'bpm' | 'key' | 'kind' | 'type' | 'tags' | null;

const BPM_PRESETS: [string, number, number][] = [
  ['70–90', 70, 90],
  ['90–110', 90, 110],
  ['120–130', 120, 130],
  ['130–150', 130, 150],
  ['150–170', 150, 170],
  ['170–180', 170, 180],
];

const TYPE_OPTS: [string, FileType[]][] = [
  ['audio', ['audio']],
  ['midi', ['midi']],
  ['presets', ['preset']],
  ['racks & clips', ['rack', 'clip']],
];

function FilterButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button className={'filter-btn' + (active ? ' active' : '')} onClick={onClick}>
      {label}
      <ChevronDown size={11} />
    </button>
  );
}

export function FilterBar({ tagCounts }: { tagCounts: [string, number][] }) {
  const f = useStore((s) => s.filters);
  const projectKey = useStore((s) => s.settings.projectKey);
  const projectBpm = useStore((s) => s.settings.projectBpm);
  const [open, setOpen] = useState<Open>(null);
  const toggle = (o: Open) => setOpen((cur) => (cur === o ? null : o));
  const close = () => setOpen(null);
  const n = activeFilterCount(f);
  const proj = parseKeyLabel(projectKey);

  const bpmLabel = f.bpmMin != null || f.bpmMax != null ? `${f.bpmMin ?? '…'}–${f.bpmMax ?? '…'}` : 'BPM';
  const keyLabel = f.matchProject ? `fits ${projectKey ?? '?'}` : f.keys.length ? f.keys.slice(0, 2).join(', ') + (f.keys.length > 2 ? '…' : '') : 'key';
  const kindLabel = f.kind === 'all' ? 'one-shots & loops' : f.kind === 'loop' ? 'loops' : 'one-shots';
  const typeLabel = f.types.length ? TYPE_OPTS.filter(([, t]) => t.every((x) => f.types.includes(x))).map(([l]) => l).join(', ') || 'type' : 'type';
  const tagLabel = f.tags.length ? f.tags.map((t) => '#' + t).join(' ') : 'tags';

  return (
    <div className="filterbar">
      <div className="anchor">
        <FilterButton label={bpmLabel} active={f.bpmMin != null || f.bpmMax != null} onClick={() => toggle('bpm')} />
        <Popover open={open === 'bpm'} onClose={close} width={210}>
          <div className="pop-title">bpm range</div>
          <div className="bpm-inputs">
            <input type="number" placeholder="min" value={f.bpmMin ?? ''} onChange={(e) => setFilters({ bpmMin: e.target.value ? Number(e.target.value) : null })} aria-label="Minimum BPM" />
            <span>–</span>
            <input type="number" placeholder="max" value={f.bpmMax ?? ''} onChange={(e) => setFilters({ bpmMax: e.target.value ? Number(e.target.value) : null })} aria-label="Maximum BPM" />
          </div>
          <div className="chip-grid">
            {BPM_PRESETS.map(([l, lo, hi]) => (
              <button key={l} className={'chip-btn' + (f.bpmMin === lo && f.bpmMax === hi ? ' on' : '')} onClick={() => setFilters({ bpmMin: lo, bpmMax: hi })}>{l}</button>
            ))}
            <button className="chip-btn" onClick={() => setFilters({ bpmMin: projectBpm - 5, bpmMax: projectBpm + 5 })}>project ±5</button>
          </div>
          <button className="link-btn" onClick={() => setFilters({ bpmMin: null, bpmMax: null })}>clear</button>
        </Popover>
      </div>

      <div className="anchor">
        <FilterButton label={keyLabel} active={f.keys.length > 0 || f.matchProject} onClick={() => toggle('key')} />
        <Popover open={open === 'key'} onClose={close} width={256}>
          <label className="check-row">
            <input type="checkbox" checked={f.matchProject} disabled={!proj} onChange={(e) => setFilters({ matchProject: e.target.checked })} />
            fits project key {proj ? `(${projectKey} · ${camelotLabel(proj)})` : '(set it in the footer)'}
          </label>
          {(['', 'm'] as const).map((mode) => (
            <div key={mode}>
              <div className="pop-title">{mode ? 'minor' : 'major'}</div>
              <div className="key-grid">
                {KEY_NAMES.map((k) => {
                  const label = k + mode;
                  const on = f.keys.includes(label);
                  return (
                    <button key={label} className={'chip-btn' + (on ? ' on' : '')} onClick={() => setFilters({ keys: on ? f.keys.filter((x) => x !== label) : [...f.keys, label] })}>
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <button className="link-btn" onClick={() => setFilters({ keys: [], matchProject: false })}>clear</button>
        </Popover>
      </div>

      <div className="anchor">
        <FilterButton label={kindLabel} active={f.kind !== 'all'} onClick={() => toggle('kind')} />
        <Popover open={open === 'kind'} onClose={close} width={170}>
          {(['all', 'oneshot', 'loop'] as const).map((k) => (
            <button key={k} className={'menu-item' + (f.kind === k ? ' checked' : '')} onClick={() => { setFilters({ kind: k }); close(); }}>
              {k === 'all' ? 'one-shots & loops' : k === 'loop' ? 'loops only' : 'one-shots only'}
            </button>
          ))}
        </Popover>
      </div>

      <div className="anchor">
        <FilterButton label={typeLabel} active={f.types.length > 0} onClick={() => toggle('type')} />
        <Popover open={open === 'type'} onClose={close} width={170}>
          {TYPE_OPTS.map(([l, types]) => {
            const on = types.every((t) => f.types.includes(t));
            return (
              <label key={l} className="check-row">
                <input type="checkbox" checked={on} onChange={() => setFilters({ types: on ? f.types.filter((t) => !types.includes(t)) : [...f.types, ...types] })} />
                {l}
              </label>
            );
          })}
        </Popover>
      </div>

      <div className="anchor">
        <FilterButton label={tagLabel} active={f.tags.length > 0} onClick={() => toggle('tags')} />
        <Popover open={open === 'tags'} onClose={close} width={240}>
          <div className="pop-title">tags in this view</div>
          <div className="chip-grid">
            {tagCounts.length === 0 && <span className="pop-hint">no tags here yet</span>}
            {tagCounts.map(([t, c]) => {
              const on = f.tags.includes(t);
              return (
                <button key={t} className={'chip-btn' + (on ? ' on' : '')} onClick={() => setFilters({ tags: on ? f.tags.filter((x) => x !== t) : [...f.tags, t] })}>
                  #{capitalize(t)} <em>{c}</em>
                </button>
              );
            })}
          </div>
          {f.tags.length > 0 && <button className="link-btn" onClick={() => setFilters({ tags: [] })}>clear</button>}
        </Popover>
      </div>

      <span className="spacer" />
      {n > 0 && (
        <button className="icon-btn" onClick={() => setState({ filters: EMPTY_FILTERS })} title="Clear all filters" aria-label="Clear all filters">
          <X size={14} />
        </button>
      )}
      <button
        className="icon-btn"
        title="Save this search"
        aria-label="Save this search"
        onClick={async () => {
          const name = await promptText('Save search as', '', 'e.g. dark 140 loops');
          if (name) saveSearch(name);
        }}
      >
        <Bookmark size={14} />
      </button>
    </div>
  );
}
