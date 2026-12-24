import type { ReactElement } from 'react';
import { iconDrawings, type IconName } from './generated/icons.tsx';
import { woodDrawings, type WoodName } from './generated/woods.tsx';

/** The sizes the design system allows (README, "Iconography"). */
export type IconSize = 16 | 20 | 24;

function Svg({ size, drawing }: { size: IconSize; drawing: ReactElement }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {drawing}
    </svg>
  );
}

/**
 * One icon as an inline `<svg>` in currentColor, at a fixed size. The React twin of
 * `Crafter.icon(name, size)` in the design system's bundle.js: same element, same
 * attributes, same drawing.
 */
export function Icon({ name, size }: { name: IconName; size: IconSize }) {
  return <Svg size={size} drawing={iconDrawings[name]} />;
}

/**
 * The size class an icon slot may carry: `cr-icon-sm` (16) or `cr-icon-lg` (24). Without
 * one, the control's styles in bundle.css size it (20 by default).
 */
export type IconSlotSize = 'sm' | 'lg';

const slotClass = (size: IconSlotSize | undefined): string => {
  switch (size) {
    case undefined:
      return 'cr-icon';
    case 'sm':
      return 'cr-icon cr-icon-sm';
    case 'lg':
      return 'cr-icon cr-icon-lg';
  }
};

/**
 * An icon inside a control: the `<i class="cr-icon" data-icon>` element of the previews,
 * already filled the way `Crafter.mount()` fills it. Its size comes from the control's
 * styles in bundle.css, or from `size`.
 */
export function IconSlot({ name, size }: { name: IconName; size?: IconSlotSize }) {
  return (
    <i className={slotClass(size)} data-icon={name} aria-hidden="true">
      <Svg size={24} drawing={iconDrawings[name]} />
    </i>
  );
}

/**
 * A wood's pictogram in an icon slot: `<i class="cr-icon" data-icon="wood-oak">`, filled
 * as `Crafter.mount()` fills it from `Crafter.icon('wood-oak')`.
 */
export function WoodSlot({ wood }: { wood: WoodName }) {
  return (
    <i className="cr-icon" data-icon={`wood-${wood}`} aria-hidden="true">
      <Svg size={24} drawing={woodDrawings[wood]} />
    </i>
  );
}
