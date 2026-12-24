import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { WoodName } from './generated/woods.tsx';
import { IconSlot, WoodSlot } from './Icon.tsx';
import { GrainSwatch } from './Mark.tsx';
import { cx, Text } from './Text.tsx';
import { TextField } from './TextField.tsx';

export type MaterialOption = {
  readonly wood: WoodName;
  /** "Oak, European". */
  readonly name: string;
  /** Its density and hardness, in a caption under the name: "680 kg/m³ · 5.0 kN". */
  readonly facts: string;
};

/** A wood's grain swatch in its slot (`cr-picker-swatch`, `data-grain`), filled as `Crafter.mount()` fills it. */
export function PickerSwatch({ wood }: { wood: WoodName }) {
  return (
    <span className="cr-picker-swatch" data-grain={wood}>
      <GrainSwatch wood={wood} />
    </span>
  );
}

export type MaterialPickerButtonProps = {
  label: string;
  /** The chosen material, or none: "None" in `ink-muted`. */
  value: MaterialOption | undefined;
  /** Ids for the label and the value, which name the button together (`aria-labelledby`); unique in the page. */
  ids: { label: string; value: string };
  open: boolean;
  onToggle: () => void;
};

/**
 * The closed picker: a labelled field whose button looks like a select (`cr-picker-btn`), with
 * the wood's pictogram, its name, its grain swatch and a chevron.
 */
function PickerButton({ value, ids, open, onToggle }: Omit<MaterialPickerButtonProps, 'label'>) {
  return (
    <button
      className="cr-picker-btn"
      type="button"
      aria-expanded={open ? 'true' : 'false'}
      aria-labelledby={`${ids.label} ${ids.value}`}
      onClick={onToggle}
    >
      {value === undefined ? (
        <span className="cr-grow cr-muted" id={ids.value}>
          None
        </span>
      ) : (
        <>
          <WoodSlot wood={value.wood} />
          <span className="cr-grow" id={ids.value}>
            {value.name}
          </span>
          <PickerSwatch wood={value.wood} />
        </>
      )}
      <IconSlot name="chevron-down" />
    </button>
  );
}

/**
 * A specimen-only state of an option, drawn without the pointer or the keyboard
 * (`cr-option-hover`, `cr-option-focus`, `cr-option-selected`).
 */
export type OptionLook = 'hover' | 'focus' | 'selected';

export type MaterialPopoverProps = {
  /** The search field's words and value; the search matches the name, the Latin and the Czech name (the screen's job). */
  search: { label: string; placeholder: string; value: string; onChange: (value: string) => void };
  /** The group's name and count, in `overline`: "Woods · 18". */
  legend: string;
  /** The radio group's name, unique in the page. */
  name: string;
  options: readonly MaterialOption[];
  value: WoodName | undefined;
  onChange: (wood: WoodName) => void;
  /** Escape in the popover. */
  onClose: () => void;
  /** Draw the popover in the flow (`position: static`), for a specimen. */
  inFlow?: boolean;
  /** Specimen-only looks, by wood. */
  looks?: Partial<Readonly<Record<WoodName, OptionLook>>>;
};

const lookClass = (look: OptionLook | undefined): string | undefined => {
  switch (look) {
    case undefined:
      return undefined;
    case 'hover':
      return 'cr-option-hover';
    case 'focus':
      return 'cr-option-focus';
    case 'selected':
      return 'cr-option-selected';
  }
};

/**
 * The open picker (`cr-pop`): a search field and the options, each a real radio input inside
 * its label, so the arrow keys move the choice and Space picks it. Escape closes it.
 */
export function MaterialPopover({
  search,
  legend,
  name,
  options,
  value,
  onChange,
  onClose,
  inFlow = false,
  looks = {},
}: MaterialPopoverProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onClose();
  };
  return (
    <div
      className="cr-pop"
      style={inFlow ? { position: 'static' } : undefined}
      role="dialog"
      aria-label="Choose a material"
      onKeyDown={onKeyDown}
    >
      <TextField
        label={search.label}
        type="search"
        placeholder={search.placeholder}
        value={search.value}
        width="auto"
        onChange={search.onChange}
      />
      <fieldset className="cr-options">
        <Text style="overline" muted as="legend">
          {legend}
        </Text>
        {options.map((option) => (
          <label key={option.wood} className={cx('cr-option', lookClass(looks[option.wood]))}>
            <input
              type="radio"
              name={name}
              checked={option.wood === value}
              onChange={() => {
                onChange(option.wood);
              }}
            />
            <WoodSlot wood={option.wood} />
            <span className="cr-option-text">
              <Text style="body">{option.name}</Text>
              <Text style="caption" muted>
                {option.facts}
              </Text>
            </span>
            <PickerSwatch wood={option.wood} />
          </label>
        ))}
      </fieldset>
    </div>
  );
}

export type MaterialPickerProps = MaterialPickerButtonProps & {
  /** The popover, shown while `open`. */
  popover: Omit<MaterialPopoverProps, 'inFlow' | 'looks' | 'onClose'>;
  /** Called with false on Escape. */
  onOpenChange: (open: boolean) => void;
};

/**
 * Chooses a part's material from woods shown as pictogram, name and grain swatch: the
 * design system's MaterialPicker. Closed it reads like a select; open, the popover sits under
 * the button. On Escape focus goes back to the button.
 */
export function MaterialPicker({
  label,
  value,
  ids,
  open,
  onToggle,
  popover,
  onOpenChange,
}: MaterialPickerProps) {
  const picker = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    // Back to the button when the popover closes, so the keyboard does not lose its place.
    if (wasOpen.current && !open) picker.current?.querySelector<HTMLButtonElement>('.cr-picker-btn')?.focus();
    wasOpen.current = open;
  }, [open]);
  return (
    <div className="cr-field" style={{ width: 'auto' }}>
      <span className="cr-field-label" id={ids.label}>
        {label}
      </span>
      <div className="cr-picker" ref={picker}>
        <PickerButton value={value} ids={ids} open={open} onToggle={onToggle} />
        {open ? (
          <MaterialPopover
            {...popover}
            onClose={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
