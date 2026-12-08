import { Icon } from './Icon';
import { useEffect, useState } from 'react';
import { describeTimeControl, PRESETS, type ClockMode, type Stage, type TimeControl } from '../../../shared/clock';
import { VARIANT_IDS, VARIANTS, type VariantId } from '../../../shared/variants';
import { api } from '../lib/api';

export function VariantSelect({ value, onChange, only }: { value: VariantId; onChange: (v: VariantId) => void; only?: (v: VariantId) => boolean }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value as VariantId)}>
      {VARIANT_IDS.filter(v => !only || only(v)).map(v => (
        <option key={v} value={v}>{VARIANTS[v].name}</option>
      ))}
    </select>
  );
}

export function TimeControlPicker({ value, onChange }: { value: TimeControl; onChange: (tc: TimeControl) => void }) {
  const preset = PRESETS.findIndex(p => JSON.stringify(p.tc) === JSON.stringify(value));
  const [custom, setCustom] = useState(preset < 0);
  const asTimed: TimeControl = value.type === 'timed' ? value : { type: 'timed', mode: 'fischer' as ClockMode, stages: [{ moves: 0, base: 300_000, inc: 3000 }] };
  const num = (text: string, max: number) => Math.max(0, Math.min(max, Number(text) || 0));
  const stages = value.type === 'timed' ? value.stages : [];
  const setStage = (i: number, patch: Partial<Stage>) =>
    value.type === 'timed' && onChange({ ...value, stages: stages.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  return (
    <>
      <div className="time-tiles">
        {(['Bullet', 'Blitz', 'Rapid'] as const).map(category => (
          <div key={category}>
            <span>{category}</span>
            {PRESETS.map((p, i) => p.category === category && p.tc.type === 'timed' && (
              <button
                key={p.label}
                type="button"
                className={!custom && preset === i ? 'active' : ''}
                aria-pressed={!custom && preset === i}
                onClick={() => {
                  setCustom(false);
                  onChange(p.tc);
                }}
              >
                {p.label.endsWith('+0') ? `${p.label.slice(0, -2)} min` : p.label.replace('+', ' | ')}
              </button>
            ))}
          </div>
        ))}
      </div>
      <label>
        Time control
        <select
          value={custom ? 'custom' : preset}
          onChange={e => {
            setCustom(e.target.value === 'custom');
            onChange(e.target.value === 'custom' ? asTimed : PRESETS[Number(e.target.value)]!.tc);
          }}
        >
          {/* No clock comes first so it is easy to find. */}
          {PRESETS.map((p, i) => p.tc.type === 'unlimited' && <option key={p.label} value={i}>Unlimited (no clock)</option>)}
          {PRESETS.map((p, i) => p.tc.type !== 'unlimited' && <option key={p.label} value={i}>{p.category} {p.label}</option>)}
          <option value="custom">Custom…</option>
        </select>
      </label>
      {custom && value.type === 'timed' && (
        <div className="custom-clock">
          <label>
            Increment type
            <select value={value.mode} onChange={e => onChange({ ...value, mode: e.target.value as ClockMode })}>
              <option value="fischer">Fischer increment</option>
              <option value="bronstein">Bronstein</option>
              <option value="delay">Simple delay</option>
            </select>
          </label>
          {stages.map((s, i) => (
            <div className="row" key={i}>
              {i < stages.length - 1 && (
                <label>Moves<input type="number" min={1} max={200} value={s.moves} onChange={e => setStage(i, { moves: Math.round(num(e.target.value, 200)) })} /></label>
              )}
              <label>Minutes<input type="number" min={0} max={1440} step="0.5" value={s.base / 60000} onChange={e => setStage(i, { base: Math.round(num(e.target.value, 1440) * 60000) })} /></label>
              <label>Sec / move<input type="number" min={0} max={600} value={s.inc / 1000} onChange={e => setStage(i, { inc: Math.round(num(e.target.value, 600) * 1000) })} /></label>
              {stages.length > 1 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...value, stages: stages.filter((_, j) => j !== i).map((x, j, all) => (j === all.length - 1 ? { ...x, moves: 0 } : x)) })}
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
          ))}
          {stages.length < 4 && (
            <button
              type="button"
              onClick={() => onChange({ ...value, stages: [...stages.map((x, j) => (j === stages.length - 1 ? { ...x, moves: 40 } : x)), { moves: 0, base: 900_000, inc: stages[0]!.inc }] })}
            >
              + Add stage
            </button>
          )}
          <p className="muted">{describeTimeControl(value)}</p>
        </div>
      )}
    </>
  );
}

export interface PositionChoice {
  variant: VariantId;
  startFen: string;
  chess960: string;
}

export function PositionFields({ value, onChange, only }: { value: PositionChoice; onChange: (v: PositionChoice) => void; only?: (v: VariantId) => boolean }) {
  return (
    <>
      <label>
        Variant
        <VariantSelect value={value.variant} only={only} onChange={variant => onChange({ ...value, variant, startFen: '' })} />
      </label>
      {value.variant === 'chess960' && !value.startFen && (
        <label>
          Position number 0–959 (blank = random)
          <input type="number" min={0} max={959} value={value.chess960} onChange={e => onChange({ ...value, chess960: e.target.value })} />
        </label>
      )}
      <label>
        Custom start (FEN, optional)
        <input value={value.startFen} placeholder="Leave empty for the normal start" onChange={e => onChange({ ...value, startFen: e.target.value })} />
      </label>
    </>
  );
}

export const chess960Number = (v: PositionChoice) =>
  v.variant === 'chess960' && v.chess960 !== '' ? Math.max(0, Math.min(959, Math.floor(Number(v.chess960)))) : undefined;

export function useProfileNames(): string[] {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    api.profiles().then(p => setNames(p.map(x => x.name)), () => {});
  }, []);
  return names;
}

export function NameInput({ value, onChange, label = 'Your name' }: { value: string; onChange: (v: string) => void; label?: string }) {
  const names = useProfileNames();
  const id = `names-${label.replace(/\W/g, '')}`;
  return (
    <label>
      {label}
      <input list={id} value={value} maxLength={24} placeholder="Name or profile" onChange={e => onChange(e.target.value)} />
      <datalist id={id}>{names.map(n => <option key={n} value={n} />)}</datalist>
    </label>
  );
}
