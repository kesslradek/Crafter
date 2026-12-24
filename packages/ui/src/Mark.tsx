import { grainDrawings } from './generated/grains.tsx';
import { markDrawings, type MarkName } from './generated/marks.tsx';
import type { WoodName } from './generated/woods.tsx';

/**
 * A mark drawn like an icon, in currentColor: the twin of `Crafter.mark(name, label)`. With a
 * label it is an image with that name; without one it is hidden from screen readers.
 */
export function Mark({ name, label }: { name: MarkName; label?: string }) {
  const m = markDrawings[name];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${m.width} ${m.height}`}
      width={m.width}
      height={m.height}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap={m.round ? 'round' : undefined}
      strokeLinejoin={m.round ? 'round' : undefined}
      role={label === undefined ? undefined : 'img'}
      aria-label={label}
      aria-hidden={label === undefined ? 'true' : undefined}
      focusable="false"
    >
      {m.drawing}
    </svg>
  );
}

/** A mark in its slot (`data-mark`, `data-label`), filled as `Crafter.mount()` fills it. */
export function MarkSlot({ className, name, label }: { className: string; name: MarkName; label?: string }) {
  return (
    <span className={className} data-mark={name} data-label={label}>
      <Mark name={name} {...(label === undefined ? {} : { label })} />
    </span>
  );
}

/**
 * A wood's long-cut grain swatch, the twin of `Crafter.grain(name, width)`: 48 wide by
 * default, half as tall as it is wide.
 */
export function GrainSwatch({ wood, width = 48 }: { wood: WoodName; width?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 24"
      width={width}
      height={width / 2}
      aria-hidden="true"
      focusable="false"
    >
      {grainDrawings[wood]}
    </svg>
  );
}
