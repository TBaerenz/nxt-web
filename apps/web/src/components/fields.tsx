import { useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { iconUrl } from '../lib/icons';
import { WiredContext } from './wired';
import { t } from '../lib/i18n';

/** A labelled row in the configuration panel. */
export function Field({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: string | undefined;
  children: ReactNode;
}) {
  const wired = useContext(WiredContext).has(label);
  return (
    <div className="field" role="group" aria-label={t(label)}>
      <span className="label">
        {icon && <img src={iconUrl(icon)} alt="" />}
        {t(label)}
      </span>
      {wired ? (
        <fieldset
          className="controls wired"
          disabled
          title={t('This value comes from a data wire, so the setting here is not used.')}
        >
          {children}
          <span className="wired-note">{t('⇠ from a wire')}</span>
        </fieldset>
      ) : (
        <div className="controls">{children}</div>
      )}
    </div>
  );
}

/**
 * Number box that lets the user clear all digits while editing and restores
 * the previous valid number on blur if left empty or invalid.
 */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  label,
  width,
  clamp,
}: {
  value: number;
  onChange(value: number): void;
  min?: number;
  max?: number;
  step?: number;
  label: string;
  width?: number;
  /** When true, only commits values inside [min, max] and clamps on blur. */
  clamp?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const focusedRef = useRef(false);
  const beforeEditRef = useRef(value);

  useLayoutEffect(() => {
    if (!focusedRef.current && inputRef.current) {
      inputRef.current.value = Number.isFinite(value) ? String(value) : '';
    }
  }, [value]);

  const inRange = (n: number) => (min === undefined || n >= min) && (max === undefined || n <= max);

  return (
    <input
      ref={inputRef}
      className="num-input"
      type="number"
      aria-label={t(label)}
      defaultValue={Number.isFinite(value) ? value : ''}
      min={min}
      max={max}
      step={step}
      style={width ? { width } : undefined}
      onFocus={() => {
        focusedRef.current = true;
        beforeEditRef.current = value;
      }}
      onChange={(e) => {
        const raw = e.currentTarget.value;
        if (raw === '') return;
        const n = e.currentTarget.valueAsNumber;
        if (!Number.isFinite(n)) return;
        if (!clamp || inRange(n)) onChange(n);
      }}
      onBlur={(e) => {
        focusedRef.current = false;
        const raw = e.currentTarget.value.trim();
        const n = e.currentTarget.valueAsNumber;
        if (raw === '' || !Number.isFinite(n)) {
          const prev = beforeEditRef.current;
          if (Number.isFinite(prev) && prev !== value) onChange(prev);
          e.currentTarget.value = Number.isFinite(prev) ? String(prev) : '';
          return;
        }
        let next = n;
        if (clamp) {
          if (min !== undefined && next < min) next = min;
          if (max !== undefined && next > max) next = max;
        }
        if (next !== value) onChange(next);
        e.currentTarget.value = String(next);
      }}
    />
  );
}

/** Slider plus number box, like the classic power control. */
export function Slider({
  value,
  onChange,
  min,
  max,
  label,
  end,
}: {
  value: number;
  onChange(value: number): void;
  min: number;
  max: number;
  label: string;
  /** Shown at the slider's right end (for example the right-hand motor). */
  end?: ReactNode;
}) {
  return (
    <>
      <input
        type="range"
        aria-label={t(label)}
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
      {end}
      <NumberInput
        value={value}
        onChange={onChange}
        min={min}
        max={max}
        label={t('{label} value', { label: t(label) })}
        width={46}
      />
    </>
  );
}

/** Group of radio buttons. */
export function Radios<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange(value: T): void;
}) {
  return (
    <>
      {options.map(([key, text]) => (
        <label key={key} className="radio">
          <input type="radio" name={name} checked={value === key} onChange={() => onChange(key)} />
          {t(text)}
        </label>
      ))}
    </>
  );
}

/** Drop-down list. */
export function Select<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange(value: T): void;
  label: string;
}) {
  return (
    <select
      aria-label={t(label)}
      value={String(value)}
      onChange={(e) => {
        const match = options.find(([key]) => String(key) === e.target.value);
        if (match) onChange(match[0]);
      }}
    >
      {options.map(([key, text]) => (
        <option key={String(key)} value={String(key)}>
          {t(text)}
        </option>
      ))}
    </select>
  );
}

/** Up / down / stop direction buttons. */
export function DirectionButtons({
  value,
  onChange,
}: {
  value: 'forward' | 'backward' | 'stop';
  onChange(value: 'forward' | 'backward' | 'stop'): void;
}) {
  const options = [
    ['forward', '▲', t('Forward')],
    ['backward', '▼', t('Backward')],
    ['stop', '■', t('Stop')],
  ] as const;
  return (
    <div className="dir-buttons" role="radiogroup" aria-label={t('Direction')}>
      {options.map(([key, glyph, text]) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          aria-label={text}
          title={text}
          className={`dir-btn ${value === key ? 'on' : ''}`}
          onClick={() => onChange(key)}
        >
          {glyph}
        </button>
      ))}
    </div>
  );
}
