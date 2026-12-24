import { useEffect, useRef } from 'react';
import { cx } from './Text.tsx';

export type CheckboxProps = {
  /** What is ticked: "Dry fit done". Always given, also where it is not shown. */
  label: string;
  /** Show the label to screen readers only (`cr-sr-only`), as in a table's checkbox column. */
  labelHidden?: boolean;
  checked: boolean;
  /** The mixed state, for a parent whose children are partly ticked: a bar instead of a tick. */
  mixed?: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
};

/**
 * Ticks something off, or picks any number of items: the design system's Checkbox, a real
 * `<input type="checkbox">` inside its `<label class="cr-check">`.
 */
export function Checkbox({
  label,
  labelHidden = false,
  checked,
  mixed = false,
  disabled = false,
  onChange,
}: CheckboxProps) {
  const input = useRef<HTMLInputElement>(null);
  // `indeterminate` is a property with no attribute; the preview's data-indeterminate marks it.
  useEffect(() => {
    if (input.current !== null) input.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <label className={cx('cr-check', disabled && 'cr-disabled')}>
      <input
        ref={input}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        data-indeterminate={mixed ? '' : undefined}
        onChange={(event) => {
          onChange(event.currentTarget.checked);
        }}
      />
      {labelHidden ? <span className="cr-sr-only">{label}</span> : label}
    </label>
  );
}
