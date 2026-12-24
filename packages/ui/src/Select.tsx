export type SelectOption<Value extends string> = {
  readonly value: Value;
  /** The words shown. When they are the value itself, the `<option>` carries no `value`. */
  readonly label: string;
};

export type SelectProps<Value extends string> = {
  label: string;
  /** Six or more options; fewer belong in radios or a segmented control. */
  options: readonly SelectOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean;
};

/** Picks one option from a long list: the design system's Select, a native `<select>`. */
export function Select<Value extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: SelectProps<Value>) {
  return (
    <label className="cr-field">
      <span className="cr-field-label">{label}</span>
      <span className="cr-select">
        <select
          value={value}
          disabled={disabled}
          onChange={(event) => {
            const chosen = options.find((option) => option.value === event.currentTarget.value);
            if (chosen !== undefined) onChange(chosen.value);
          }}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value === option.label ? undefined : option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}
