import type { IconName } from './generated/icons.tsx';
import { IconSlot } from './Icon.tsx';

export type Segment<Value extends string> = {
  readonly value: Value;
  /** One or two words: "Exploded". */
  readonly label: string;
  readonly icon?: IconName;
};

export type SegmentedControlProps<Value extends string> = {
  /** Names the group for screen readers: "Model view". */
  label: string;
  name: string;
  /** Two to four views of the same thing. */
  segments: readonly [Segment<Value>, Segment<Value>, ...Segment<Value>[]];
  value: Value;
  onChange: (value: Value) => void;
};

/** Switches between views of one thing: the design system's SegmentedControl, real radio inputs. */
export function SegmentedControl<Value extends string>({
  label,
  name,
  segments,
  value,
  onChange,
}: SegmentedControlProps<Value>) {
  return (
    <div className="cr-seg" role="radiogroup" aria-label={label}>
      {segments.map((segment) => (
        <label key={segment.value}>
          <input
            type="radio"
            name={name}
            checked={segment.value === value}
            onChange={() => {
              onChange(segment.value);
            }}
          />
          <span>
            {segment.icon === undefined ? null : <IconSlot name={segment.icon} />}
            {segment.label}
          </span>
        </label>
      ))}
    </div>
  );
}
