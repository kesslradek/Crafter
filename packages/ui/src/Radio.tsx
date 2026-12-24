import type { ReactNode } from 'react';
import { cx } from './Text.tsx';

export type RadioProps = {
  /** The option's words. Always given, also where it is not shown. */
  label: string;
  /** Show the label to screen readers only, as in a table's radio column. */
  labelHidden?: boolean;
  /** The group's name: every radio of one choice has the same. */
  name: string;
  checked: boolean;
  disabled?: boolean;
  /** Called when this option is chosen. */
  onSelect: () => void;
  /** A caption under the label (`cr-val`): what the option means, or what follows from it. */
  description?: string;
  /** The label is a figure with its unit, in `dimension`: "473.4 mm". */
  figure?: boolean;
};

/** One option of a choice: a real `<input type="radio">` inside its `<label class="cr-radio">`. */
export function Radio({
  label,
  labelHidden = false,
  name,
  checked,
  disabled = false,
  onSelect,
  description,
  figure = false,
}: RadioProps) {
  const words = figure ? <span className="cr-t-dimension">{label}</span> : label;
  return (
    <label className={cx('cr-radio', disabled && 'cr-disabled')}>
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={() => {
          onSelect();
        }}
      />
      {labelHidden ? (
        <span className="cr-sr-only">{label}</span>
      ) : description === undefined ? (
        words
      ) : (
        <span className="cr-val">
          {figure ? words : <span>{label}</span>}
          <span className="cr-t-caption cr-muted">{description}</span>
        </span>
      )}
    </label>
  );
}

export type RadioOption<Value extends string> = {
  readonly value: Value;
  readonly label: string;
  readonly disabled?: boolean;
  readonly description?: string;
  readonly figure?: boolean;
};

export type RadioGroupProps<Value extends string> = {
  /** The question, as the group's `legend`: "Cutting". */
  legend: string;
  name: string;
  /** Two to five options, the usual one first. */
  options: readonly RadioOption<Value>[];
  value: Value | undefined;
  onChange: (value: Value) => void;
  /** After the options, inside the group: what follows from the choice, or a field the choice opens. */
  children?: ReactNode;
};

/** Picks exactly one of a few options: the design system's Radio group (`fieldset.cr-group`). */
export function RadioGroup<Value extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  children,
}: RadioGroupProps<Value>) {
  return (
    <fieldset className="cr-group">
      <legend>{legend}</legend>
      {options.map((option) => (
        <Radio
          key={option.value}
          label={option.label}
          name={name}
          checked={option.value === value}
          disabled={option.disabled ?? false}
          {...(option.description === undefined ? {} : { description: option.description })}
          figure={option.figure ?? false}
          onSelect={() => {
            onChange(option.value);
          }}
        />
      ))}
      {children}
    </fieldset>
  );
}
