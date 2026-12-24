import type { IconName } from './generated/icons.tsx';
import { IconSlot } from './Icon.tsx';

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

export type ButtonProps = {
  variant: ButtonVariant;
  /** Sentence case, starting with a verb: "Export pack". */
  label: string;
  /** One leading icon. */
  icon?: IconName;
  /** `control-touch` height, for the workshop and phone views. */
  touch?: boolean;
  disabled?: boolean;
  /** `button` unless the button submits a form. */
  type?: 'button' | 'submit';
  onClick?: () => void;
};

const variantClass = (variant: ButtonVariant): string => {
  switch (variant) {
    case 'primary':
      return 'cr-btn-primary';
    case 'secondary':
      return 'cr-btn-secondary';
    case 'quiet':
      return 'cr-btn-quiet';
    case 'danger':
      return 'cr-btn-danger';
  }
};

/** Starts an action. The design system's Button: `cr-btn` and one variant class. */
export function Button({
  variant,
  label,
  icon,
  touch = false,
  disabled = false,
  type = 'button',
  onClick,
}: ButtonProps) {
  const className = ['cr-btn', variantClass(variant), ...(touch ? ['cr-btn-touch'] : [])].join(' ');
  return (
    <button className={className} disabled={disabled} type={type} onClick={onClick}>
      {icon === undefined ? null : <IconSlot name={icon} />}
      {label}
    </button>
  );
}
