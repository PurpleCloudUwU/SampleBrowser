import { useEffect, useRef } from 'react';
import { engine, usePlayback } from '../lib/audio';
import { dbToGain, fmtDb, gainToDb, gainToPos, MAX_GAIN, posToGain, UNITY_POS } from '../lib/gain';

/**
 * Vertical volume fader with a level meter in its track.
 * Drag or scroll to change, double-click for 0 dB, arrow keys for ±1 dB.
 */
export function Fader({ value, onChange, height = 84, label = 'Preview volume' }: { value: number; onChange: (gain: number) => void; height?: number; label?: string }) {
  const railRef = useRef<HTMLDivElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const peakRef = useRef<HTMLDivElement>(null);
  const playing = usePlayback();
  const pos = gainToPos(value);

  // Level meter: smooth fall, short peak hold.
  useEffect(() => {
    let raf = 0;
    let shown = 0;
    let hold = 0;
    let holdUntil = 0;
    const tick = () => {
      const lvl = gainToPos(Math.min(MAX_GAIN, engine.level()));
      shown = lvl > shown ? lvl : Math.max(lvl, shown - 0.018);
      const now = performance.now();
      if (lvl >= hold || now > holdUntil) {
        hold = lvl;
        holdUntil = now + 900;
      }
      // The meter is a full-height gradient (green → yellow → red) revealed from the bottom.
      if (meterRef.current) meterRef.current.style.clipPath = `inset(${(1 - shown) * 100}% 0 0 0)`;
      if (peakRef.current) {
        peakRef.current.style.bottom = `${hold * 100}%`;
        peakRef.current.style.opacity = hold > 0.02 ? '1' : '0';
        peakRef.current.classList.toggle('clip', hold > UNITY_POS);
      }
      if (playing || shown > 0.001) raf = requestAnimationFrame(tick);
      else if (meterRef.current) meterRef.current.style.clipPath = 'inset(100% 0 0 0)';
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const setFromPointer = (clientY: number) => {
    const r = railRef.current!.getBoundingClientRect();
    const p = 1 - (clientY - r.top) / r.height;
    let g = posToGain(p);
    if (Math.abs(p - UNITY_POS) < 0.015) g = 1; // gentle snap at 0 dB
    onChange(g);
  };

  const stepDb = (delta: number) => {
    const db = gainToDb(value);
    const next = db === -Infinity ? (delta > 0 ? -60 : -Infinity) : db + delta;
    onChange(next === -Infinity || next < -60 ? 0 : Math.min(MAX_GAIN, dbToGain(next)));
  };

  return (
    <div className="fader" style={{ height }} title={`${label}: ${fmtDb(value)} · double-click for 0 dB`}>
      <div
        className="fader-track"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={-60}
        aria-valuemax={6}
        aria-valuenow={Math.max(-60, Math.round(gainToDb(value) * 10) / 10)}
        aria-valuetext={fmtDb(value)}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.focus();
          setFromPointer(e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) setFromPointer(e.clientY);
        }}
        onDoubleClick={() => onChange(1)}
        onWheel={(e) => stepDb(e.deltaY < 0 ? 1 : -1)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            stepDb(e.shiftKey ? 0.5 : 1);
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopPropagation();
            stepDb(e.shiftKey ? -0.5 : -1);
          } else if (e.key === '0') onChange(1);
        }}
      >
        <div ref={railRef} className="fader-rail">
          <div className="fader-groove">
            <div ref={meterRef} className="fader-meter" style={{ clipPath: 'inset(100% 0 0 0)' }} />
          </div>
          <div ref={peakRef} className="fader-peak" />
          <div className="fader-unity" style={{ bottom: `${UNITY_POS * 100}%` }} />
          <div className="fader-cap" style={{ bottom: `${pos * 100}%` }} />
        </div>
      </div>
      <div className="fader-db">{fmtDb(value).replace(' dB', '')}</div>
    </div>
  );
}
