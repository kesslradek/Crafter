import type { ReactNode } from 'react';
import type { IconName } from './generated/icons.tsx';
import { IconSlot } from './Icon.tsx';
import { cx } from './Text.tsx';

export type IconButtonProps = {
  icon: IconName;
  /** The action, as `aria-label`; its tooltip says the same words: "Reset view". */
  label: string;
  /**
   * For a tool that stays on (section view): `aria-pressed`. Leave it out for a one-off
   * action, which then carries no `aria-pressed` at all.
   */
  pressed?: boolean;
  disabled?: boolean;
  /** `control-touch` size, for the workshop and phone views. */
  touch?: boolean;
  onClick?: () => void;
};

/** A button that is only an icon, for toolbars and row ends: the design system's IconButton. */
export function IconButton({
  icon,
  label,
  pressed,
  disabled = false,
  touch = false,
  onClick,
}: IconButtonProps) {
  return (
    <button
      className={cx('cr-iconbtn', touch && 'cr-iconbtn-touch')}
      type="button"
      aria-label={label}
      aria-pressed={pressed === undefined ? undefined : pressed ? 'true' : 'false'}
      disabled={disabled}
      onClick={onClick}
    >
      <IconSlot name={icon} />
    </button>
  );
}

/** A group of viewer tools (`cr-toolbar`), named for screen readers: "View". */
export function Toolbar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="cr-toolbar" role="toolbar" aria-label={label}>
      {children}
    </div>
  );
}

/** A thin line between groups of tools in a toolbar. */
export function ToolbarSeparator() {
  return <span className="cr-toolbar-sep"></span>;
}
