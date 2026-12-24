import { iconDrawings, type IconName } from './generated/icons.tsx';

/** The sizes the design system allows (README, "Iconography"). */
export type IconSize = 16 | 20 | 24;

/**
 * One icon as an inline `<svg>` in currentColor, at a fixed size. The React twin of
 * `Crafter.icon(name, size)` in the design system's bundle.js: same element, same
 * attributes, same drawing.
 */
export function Icon({ name, size }: { name: IconName; size: IconSize }) {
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
      {iconDrawings[name]}
    </svg>
  );
}

/**
 * An icon inside a control: the `<i class="cr-icon" data-icon>` element of the previews,
 * already filled the way `Crafter.mount()` fills it. Its size comes from the control's
 * styles in bundle.css, not from a prop.
 */
export function IconSlot({ name }: { name: IconName }) {
  return (
    <i className="cr-icon" data-icon={name} aria-hidden="true">
      <Icon name={name} size={24} />
    </i>
  );
}
