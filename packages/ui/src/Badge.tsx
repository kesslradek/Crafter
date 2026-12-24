import type { IconName } from './generated/icons.tsx';
import { IconSlot } from './Icon.tsx';

/**
 * The paint of a badge, named after its `cr-badge-*` class. Which states use which
 * paint is the design system's "Statuses" table:
 *
 * - `open`: open. Dashed outline, no fill.
 * - `reserved`: reserved.
 * - `good`: resolved, passed, released.
 * - `danger`: failed, clash, safety warning. The only solid badge.
 * - `neutral`: draft, remark, not started, geometry changed, and labels such as "Cut to fit".
 */
export type BadgeStatus = 'open' | 'reserved' | 'good' | 'danger' | 'neutral';

/** The icons each status may carry: one icon per meaning (README, "Statuses"). */
type BadgeIcons = {
  open: 'status-open';
  reserved: 'status-reserved';
  good: 'status-resolved' | 'check' | 'lock';
  danger: 'status-fail' | 'warning';
  /** `revision` only for "Geometry changed", the one accepted exception (README, "Statuses"). */
  neutral: 'unlock' | 'revision';
};

export type BadgeProps = {
  [S in BadgeStatus]: {
    status: S;
    /** One or two words, the same word for the same state everywhere. */
    label: string;
  } & (S extends 'neutral' ? { icon?: BadgeIcons[S] } : { icon: BadgeIcons[S] });
}[BadgeStatus];

const statusClass = (status: BadgeStatus): string | undefined => {
  switch (status) {
    case 'open':
      return 'cr-badge-open';
    case 'reserved':
      return 'cr-badge-reserved';
    case 'good':
      return 'cr-badge-good';
    case 'danger':
      return 'cr-badge-danger';
    case 'neutral':
      return undefined;
  }
};

/** Shows the state of a placeholder, check, note or revision, as an icon and a word. */
export function Badge(props: BadgeProps) {
  const modifier = statusClass(props.status);
  const className = modifier === undefined ? 'cr-badge' : `cr-badge ${modifier}`;
  const icon: IconName | undefined = props.icon;
  return (
    <span className={className}>
      {icon === undefined ? null : <IconSlot name={icon} />}
      {props.label}
    </span>
  );
}
