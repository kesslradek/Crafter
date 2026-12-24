import type { CSSProperties } from 'react';
import { IconSlot } from './Icon.tsx';
import { cx } from './Text.tsx';

type FieldCommon = {
  /** Above the field, and still there once it is filled. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /**
   * A width for the field, as a CSS length made of tokens ("calc(var(--space-6) * 5)", or
   * "auto" to fill a column). `cr-field` is 220 px wide otherwise.
   */
  width?: string;
} & (
  | {
      /** A line under the field: what it is for. */
      help?: string;
      error?: undefined;
    }
  | {
      help?: undefined;
      /** What is wrong, naming the value: "P-03 is already used." Marks the field invalid. */
      error: string;
    }
);

export type TextFieldProps = FieldCommon & {
  /** Shown while the field is empty; never the label and never an instruction: "Not set". */
  placeholder?: string;
  /** `search` for a field that filters a list. */
  type?: 'text' | 'search';
};

const fieldStyle = (width: string | undefined): CSSProperties | undefined =>
  width === undefined ? undefined : { width };

function Help({ help, error }: { help: string | undefined; error: string | undefined }) {
  if (error !== undefined) {
    return (
      <span className="cr-field-help">
        <IconSlot name="warning" />
        {error}
      </span>
    );
  }
  return help === undefined ? null : <span className="cr-field-help">{help}</span>;
}

/** A labelled field for one line of text: the design system's TextField (`label.cr-field`). */
export function TextField({
  label,
  value,
  onChange,
  disabled = false,
  width,
  help,
  error,
  placeholder,
  type = 'text',
}: TextFieldProps) {
  return (
    <label className={cx('cr-field', error !== undefined && 'cr-field-invalid')} style={fieldStyle(width)}>
      <span className="cr-field-label">{label}</span>
      <input
        className="cr-input"
        type={type === 'text' ? undefined : type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={error === undefined ? undefined : 'true'}
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
      />
      <Help help={help} error={error} />
    </label>
  );
}

/** The units a figure may be typed in. */
export type Unit = 'mm' | '°' | '%' | 'kg';

export type DimensionFieldProps = FieldCommon & {
  /** The unit, in a fixed suffix, so it can never be left out or mistyped. */
  unit: Unit;
};

/** A field for a figure (`cr-dim`): the value right-aligned in mono, the unit in a fixed suffix. */
export function DimensionField({
  label,
  value,
  onChange,
  disabled = false,
  width,
  help,
  error,
  unit,
}: DimensionFieldProps) {
  return (
    <label className={cx('cr-field', error !== undefined && 'cr-field-invalid')} style={fieldStyle(width)}>
      <span className="cr-field-label">{label}</span>
      <span className="cr-dim">
        <input
          className="cr-input"
          inputMode="decimal"
          value={value}
          disabled={disabled}
          aria-invalid={error === undefined ? undefined : 'true'}
          onChange={(event) => {
            onChange(event.currentTarget.value);
          }}
        />
        <span className="cr-dim-unit">{unit}</span>
      </span>
      <Help help={help} error={error} />
    </label>
  );
}
