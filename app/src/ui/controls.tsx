// The controls of a sheet, laid out one way: a name, what the setting stands at, the control, and
// one line that says what it does to the night. Where those words do not fit on the line, the line
// goes and a question mark beside the name holds them. In the glass look the slider and the switch are
// the kit's, given a grey fill of the app's and its dark theme. The kit can only draw those two in
// WebGL, so in the plain look they are plain ones of the app's own, with the same names, values
// and keys.
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { GlassTabs, type GlassTabOption } from '@/components/liquid-glass';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { isPlainLook } from '@/lib/plain-look';
import { Hint, UNSEEN, useFits, useSaid } from '@/ui/Hint';
import { radioKeys, radioStop } from '@/ui/radio-keys';
import { SET_FILL } from '@/lib/surfaces';

const ROW = 'border-t border-line-subtle py-3.5 first:border-t-0';

interface SliderRowProps {
  label: string;
  does: string;
  value: number;
  /** The value in words, with its unit. */
  shown: string;
  min: number;
  max: number;
  step?: number;
  onChange(value: number): void;
}

/** A setting that slides between two ends. */
export function SliderRow({ label, does, value, shown, min, max, step = 1, onChange }: SliderRowProps) {
  const id = useId();
  const host = useRef<HTMLDivElement>(null);
  const plain = isPlainLook();
  const { hint, line } = useSaid({ words: does, about: `About ${label}`, look: 'mt-1.5 text-label text-fg-2' });
  // The kit's slider reads its value out as a bare number. The row says it in words, so the
  // kit's input is told them.
  useEffect(() => {
    if (!plain) host.current?.querySelector('input[type="range"]')?.setAttribute('aria-valuetext', shown);
  });
  const name = 'text-body font-medium text-fg';
  return (
    <div className={ROW}>
      <div className="flex items-baseline justify-between gap-4">
        <span className="flex items-center gap-1">
          {plain ? (
            <label htmlFor={id} className={name}>
              {label}
            </label>
          ) : (
            // The kit's slider carries a label of its own, which is what names it. That one is kept
            // out of sight, and this one, set as every other row's is, out of hearing.
            <span className={name} aria-hidden>
              {label}
            </span>
          )}
          {hint}
        </span>
        <span className="text-small text-fg-soft tabular-nums" aria-hidden>
          {shown}
        </span>
      </div>
      {plain ? (
        <input
          id={id}
          type="range"
          className="plain-range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={shown}
          onChange={(event) => onChange(Number(event.target.value))}
          style={{ '--filled': `${max > min ? ((value - min) / (max - min)) * 100 : 0}%` } as CSSProperties}
        />
      ) : (
        // The kit's slider stops at a width of its own. Here it runs the width of the row. Its
        // glass is drawn on a canvas wider than its track, which is cut off at the sheet's own
        // edge so that the sheet does not scroll sideways.
        <div ref={host} className="-mx-5 overflow-x-clip px-5 [&_label]:sr-only [&>div]:max-w-none">
          <RangeSlider
            label={label}
            value={value}
            onChange={onChange}
            min={min}
            max={max}
            step={step}
            showValue={false}
            startIcon="none"
            endIcon="none"
            theme="dark"
            color={SET_FILL}
            size={coarsePointer() ? 'lg' : 'md'}
          />
        </div>
      )}
      {line}
    </div>
  );
}

/** A finger needs more to hold than a pointer does: the kit's slider is 46 px high at its large size and 34 at its middle one. */
function coarsePointer(): boolean {
  return matchMedia('(pointer: coarse)').matches;
}

interface ChoiceRowProps<T extends string> {
  label: string;
  does: string;
  value: T;
  options: readonly GlassTabOption<T>[];
  onChange(value: T): void;
}

/** A setting that is one of a few named things. */
export function ChoiceRow<T extends string>({ label, does, value, options, onChange }: ChoiceRowProps<T>) {
  const { hint, line } = useSaid({ words: does, about: `About ${label}` });
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${ROW}`}>
      <div className="min-w-[180px] flex-1">
        <div className="flex items-center gap-1 text-body font-medium text-fg">
          {label}
          {hint}
        </div>
        {line}
      </div>
      <GlassTabs aria-label={label} options={options} value={value} onValueChange={onChange} size="lg" />
    </div>
  );
}

interface SwitchRowProps {
  label: string;
  does: string;
  checked: boolean;
  onChange(checked: boolean): void;
}

/**
 * A setting that is on or off. The whole row is the switch's label, so a press anywhere on it
 * turns the switch: the kit's own is 36 px high at its largest. A button inside the label would
 * be what it names, so its question mark is only to be seen: its words stay in the label, kept out
 * of sight, for a screen reader, and they are shown while the switch has the keyboard's focus.
 */
export function SwitchRow({ label, does, checked, onChange }: SwitchRowProps) {
  const id = useId();
  const [fits, measured] = useFits(does);
  const [focused, setFocused] = useState(false);
  return (
    <label
      className={`flex min-h-12 cursor-pointer items-center justify-between gap-4 ${ROW}`}
      onFocus={(event) => setFocused(event.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-body font-medium text-fg">
          {label}
          {!fits && (
            <Hint about={`About ${label}`} mark shown={focused}>
              {does}
            </Hint>
          )}
        </span>
        <span id={`${id}-does`} ref={measured} className={fits ? 'block truncate text-label text-fg-2' : `block ${UNSEEN} text-label`}>
          {does}
        </span>
      </span>
      {isPlainLook() ? (
        <span className="plain-switch">
          <input
            type="checkbox"
            role="switch"
            checked={checked}
            aria-describedby={`${id}-does`}
            onChange={(event) => onChange(event.target.checked)}
          />
          <span aria-hidden />
        </span>
      ) : (
        // The kit writes a label of its own beside its switch unless it is given none.
        <Switch label="" checked={checked} onChange={onChange} theme="dark" color={SET_FILL} size="lg" />
      )}
    </label>
  );
}

/** A setting with a control of its own beside its words, which `stays` keeps in view whatever their length. */
export function Row({ label, does, stays = false, children }: { label: string; does: string; stays?: boolean; children: ReactNode }) {
  const { hint, line } = useSaid({ words: does, about: `About ${label}`, stays });
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${ROW}`}>
      <div className="min-w-[180px] flex-1">
        <div className="flex items-center gap-1 text-body font-medium text-fg">
          {label}
          {hint}
        </div>
        {line}
      </div>
      {children}
    </div>
  );
}

interface PickRowProps<T extends string> {
  label: string;
  does: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange(value: T): void;
}

/** A setting that is one of several named things, too many to stand side by side on a narrow screen: they wrap. */
export function PickRow<T extends string>({ label, does, value, options, onChange }: PickRowProps<T>) {
  const { hint, line } = useSaid({ words: does, about: `About ${label}` });
  return (
    <div className={ROW}>
      <div className="flex items-center gap-1 text-body font-medium text-fg">
        {label}
        {hint}
      </div>
      {line}
      <div role="radiogroup" aria-label={label} className="mt-2.5 flex flex-wrap gap-1.5" onKeyDown={radioKeys}>
        {options.map((option, index) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            tabIndex={radioStop(
              option.value === value,
              index === 0,
              options.some((one) => one.value === value)
            )}
            onClick={() => onChange(option.value)}
            className={`h-11 min-w-11 rounded-full px-4 text-small font-medium ${option.value === value ? 'bg-tab-active text-fg' : 'bg-track text-fg-2 hover:text-fg'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
