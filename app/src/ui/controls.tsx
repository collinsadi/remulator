// The controls of a sheet. They are the glass kit's, given the app's accent and its dark theme,
// and laid out one way: a name, what the setting stands at, the control, and one line that says
// what it does to the night.
import type { ReactNode } from 'react';
import { GlassTabs, type GlassTabOption } from '@/components/liquid-glass';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { ACCENT } from '@/lib/surfaces';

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
  return (
    <div className={ROW}>
      {/* The kit's slider is as wide as it lets itself be: its value sits at the end of that width. */}
      <div className="relative max-w-md">
        <span className="absolute top-0 right-1 text-small text-fg-soft tabular-nums" aria-hidden>
          {shown}
        </span>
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
          color={ACCENT}
        />
      </div>
      <p className="mt-2 text-label text-fg-2">{does}</p>
    </div>
  );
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
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${ROW}`}>
      <div className="min-w-[180px] flex-1">
        <div className="text-body font-medium text-fg">{label}</div>
        <p className="text-label text-fg-2">{does}</p>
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
 * turns the switch: the kit's own is 36 px high at its largest.
 */
export function SwitchRow({ label, does, checked, onChange }: SwitchRowProps) {
  return (
    <label className={`flex min-h-12 cursor-pointer items-center justify-between gap-4 ${ROW}`}>
      <span className="min-w-0">
        <span className="block text-body font-medium text-fg">{label}</span>
        <span className="block text-label text-fg-2">{does}</span>
      </span>
      <Switch checked={checked} onChange={onChange} theme="dark" color={ACCENT} size="lg" />
    </label>
  );
}

/** A setting with a control of its own beside its words. */
export function Row({ label, does, children }: { label: string; does: string; children: ReactNode }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${ROW}`}>
      <div className="min-w-[180px] flex-1">
        <div className="text-body font-medium text-fg">{label}</div>
        <p className="text-label text-fg-2">{does}</p>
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
  return (
    <div className={ROW}>
      <div className="text-body font-medium text-fg">{label}</div>
      <p className="text-label text-fg-2">{does}</p>
      <div role="radiogroup" aria-label={label} className="mt-2.5 flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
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
