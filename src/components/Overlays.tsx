import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight, Folder, X } from 'lucide-react';
import { normTag, setState, useStore, type MenuItem } from '../state/store';
import { capitalize } from '../lib/format';

function MenuList({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
  const [sub, setSub] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const hover = (i: number | null, delay: number) => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSub(i), delay);
  };

  return (
    <>
      {items.map((it, i) => {
        if (it.separator) return <div key={i} className="menu-sep" />;
        if (it.header) return <div key={i} className="menu-header">{it.label}</div>;
        const Icon = it.icon;
        return (
          <div key={i} className="menu-row" onMouseEnter={() => hover(it.submenu ? i : null, it.submenu ? 60 : 160)}>
            <button
              className={'menu-item' + (it.danger ? ' danger' : '') + (sub === i ? ' open' : '')}
              disabled={it.disabled}
              onClick={() => {
                if (it.submenu) return setSub(i);
                onDone();
                it.onClick?.();
              }}
            >
              <span className="menu-icon">
                {it.checked ? <Check size={13} /> : it.color ? <span className="dot" style={{ background: it.color }} /> : Icon ? <Icon size={13} /> : null}
              </span>
              <span className="menu-label">{it.label}</span>
              {it.hint && <span className="menu-hint">{it.hint}</span>}
              {it.submenu && <ChevronRight size={12} className="menu-arrow" />}
            </button>
            {it.submenu && sub === i && <SubMenu items={it.submenu} onDone={onDone} />}
          </div>
        );
      })}
    </>
  );
}

type SubPlace = { mode: 'right' | 'left' | 'inline'; dy: number };

/**
 * Opens to the right if it fits, else to the left. In a narrow window neither side may fit
 * (nothing can be drawn outside the window), so it then unfolds inside the menu instead.
 */
function SubMenu({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<SubPlace | null>(null);
  useLayoutEffect(() => {
    if (place || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const row = ref.current.parentElement!.getBoundingClientRect();
    const dy = Math.min(0, window.innerHeight - 6 - r.bottom);
    if (r.right <= window.innerWidth - 6) setPlace({ mode: 'right', dy });
    else if (row.left - r.width - 2 >= 6) setPlace({ mode: 'left', dy });
    else setPlace({ mode: 'inline', dy: 0 });
  }, [place]);

  if (place?.mode === 'inline') {
    return (
      <div className="submenu-inline">
        <MenuList items={items} onDone={onDone} />
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className={'menu submenu' + (place?.mode === 'left' ? ' left' : '')}
      style={{ marginTop: place?.dy ?? 0, visibility: place ? 'visible' : 'hidden' }}
    >
      <MenuList items={items} onDone={onDone} />
    </div>
  );
}

/** Right-click menu, rendered at the cursor and kept inside the window. */
export function ContextMenu() {
  const menu = useStore((s) => s.menu);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const close = () => setState({ menu: null });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!menu || !el) return setPos(null);
    // Re-fit whenever the menu changes size, e.g. when a submenu unfolds inside it.
    const fit = () => {
      const r = el.getBoundingClientRect();
      const next = {
        x: Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 6)),
        y: Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 6)),
      };
      setPos((cur) => (cur && cur.x === next.x && cur.y === next.y ? cur : next));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, [menu]);

  if (!menu) return null;
  return (
    <div
      ref={ref}
      className="menu"
      style={{ left: pos?.x ?? menu.x, top: pos?.y ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <MenuList items={menu.items} onDone={close} />
    </div>
  );
}

/** Small text prompt (Electron has no window.prompt). */
export function Modal() {
  const modal = useStore((s) => s.modal);
  const [value, setValue] = useState('');
  useEffect(() => setValue(modal?.value ?? ''), [modal]);
  if (!modal) return null;
  const finish = (v: string | null) => {
    setState({ modal: null });
    modal.resolve(v);
  };
  return (
    <div className="modal-backdrop" onMouseDown={() => finish(null)}>
      <form
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) finish(value.trim());
        }}
      >
        <label className="modal-title" htmlFor="modal-input">{modal.title}</label>
        <input
          id="modal-input"
          autoFocus
          value={value}
          placeholder={modal.placeholder}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && finish(null)}
        />
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={() => finish(null)}>Cancel</button>
          <button type="submit" className="btn primary" disabled={!value.trim()}>OK</button>
        </div>
      </form>
    </div>
  );
}

/** Tag editor for files and folders: own tags are editable, inherited ones are shown for context. */
export function TagDialog() {
  const d = useStore((s) => s.tagDialog);
  const [tags, setTags] = useState<string[]>([]);
  const [value, setValue] = useState('');
  useEffect(() => {
    setTags(d?.tags ?? []);
    setValue('');
  }, [d]);
  if (!d) return null;

  const add = (raw: string) => {
    const t = normTag(raw);
    if (t && !tags.includes(t)) setTags((cur) => [...cur, t]);
    setValue('');
  };
  const finish = (save: boolean) => {
    setState({ tagDialog: null });
    if (!save) return d.resolve(null);
    const pending = normTag(value);
    d.resolve(pending && !tags.includes(pending) ? [...tags, pending] : tags);
  };
  const q = normTag(value);
  const inheritedSet = new Set(d.inherited.map((i) => i.tag));
  const suggestions = d.suggestions.filter((s) => !tags.includes(s) && !inheritedSet.has(s) && (!q || s.includes(q))).slice(0, 14);

  return (
    <div className="modal-backdrop" onMouseDown={() => finish(false)}>
      <div className="modal tag-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-title">{d.title}</div>
        <div className="tag-box" onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}>
          {tags.map((t) => (
            <span key={t} className="chip">
              #{capitalize(t)}
              <button onClick={() => setTags((cur) => cur.filter((x) => x !== t))} aria-label={`Remove ${t}`}><X size={10} /></button>
            </span>
          ))}
          <input
            autoFocus
            value={value}
            placeholder={tags.length ? '' : 'type a tag + Enter'}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ',') && value.trim()) {
                e.preventDefault();
                add(value);
              } else if (e.key === 'Enter') finish(true);
              else if (e.key === 'Backspace' && !value && tags.length) setTags((cur) => cur.slice(0, -1));
              else if (e.key === 'Escape') finish(false);
            }}
            aria-label="New tag"
          />
        </div>
        {d.inherited.length > 0 && (
          <div className="tag-section">
            <div className="tag-section-title">inherited</div>
            <div className="chip-grid">
              {d.inherited.map((i) => (
                <span key={i.tag + i.from} className="chip folder" title={`from ${i.from}`}>
                  {i.from === 'file name' ? null : <Folder size={10} />}#{capitalize(i.tag)}
                </span>
              ))}
            </div>
          </div>
        )}
        {suggestions.length > 0 && (
          <div className="tag-section">
            <div className="tag-section-title">suggestions</div>
            <div className="chip-grid">
              {suggestions.map((s) => (
                <button key={s} className="chip-btn" onClick={() => add(s)}>#{capitalize(s)}</button>
              ))}
            </div>
          </div>
        )}
        <div className="modal-actions">
          <button className="btn ghost" onClick={() => finish(false)}>Cancel</button>
          <button className="btn primary" onClick={() => finish(true)}>Save</button>
        </div>
      </div>
    </div>
  );
}

/** Yes/no question, e.g. before moving files to the Recycle Bin. Enter confirms, Escape cancels. */
export function ConfirmDialog() {
  const c = useStore((s) => s.confirm);
  const [dontAsk, setDontAsk] = useState(false);
  useEffect(() => setDontAsk(false), [c]);
  if (!c) return null;
  const finish = (ok: boolean) => {
    setState({ confirm: null });
    c.resolve({ ok, dontAsk: ok && dontAsk });
  };
  return (
    <div className="modal-backdrop" onMouseDown={() => finish(false)}>
      <div
        className="modal confirm-modal"
        role="alertdialog"
        aria-labelledby="confirm-title"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') finish(false);
        }}
      >
        <div id="confirm-title" className="confirm-title">{c.title}</div>
        <p className="confirm-text">{c.message}</p>
        {c.allowSkip && (
          <label className="check-row">
            <input type="checkbox" checked={dontAsk} onChange={(e) => setDontAsk(e.target.checked)} />
            don’t ask again
          </label>
        )}
        <div className="modal-actions">
          <button className="btn ghost" onClick={() => finish(false)}>Cancel</button>
          <button className={'btn ' + (c.danger ? 'danger' : 'primary')} autoFocus onClick={() => finish(true)}>
            {c.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Toast() {
  const t = useStore((s) => s.toast);
  if (!t) return null;
  return (
    <div className="toast" key={t.id} role="status">
      {t.text}
    </div>
  );
}

/** Generic popover anchored under its trigger. Closes on outside click or Escape. */
export function Popover({ open, onClose, children, align = 'left', width, up }: { open: boolean; onClose: () => void; children: React.ReactNode; align?: 'left' | 'right'; width?: number; up?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const trigger = ref.current?.parentElement;
      if (trigger && !trigger.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ref} className={'popover ' + align + (up ? ' up' : '')} style={{ width }} onMouseDown={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}
