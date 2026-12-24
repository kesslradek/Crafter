// Sample props for every control, shared by the markup tests and the test page in
// apps/web, so the page shows exactly what the tests compared.

import type { BadgeProps } from './Badge.tsx';
import type { ButtonProps, ButtonVariant } from './Button.tsx';
import type { IconName } from './generated/icons.tsx';

/** The rows of `design-system/components/Button/preview.html`, one list per `cr-stage`, in its order. */
export const buttonPreviewRows: readonly (readonly ButtonProps[])[] = [
  [
    { variant: 'primary', label: 'Release plan' },
    { variant: 'secondary', label: 'Export pack', icon: 'export' },
    { variant: 'quiet', label: 'Cancel' },
    { variant: 'danger', label: 'Delete design', icon: 'delete' },
    { variant: 'primary', label: 'Release plan', disabled: true },
  ],
  [
    { variant: 'primary', label: 'Mark step done', icon: 'check', touch: true },
    { variant: 'secondary', label: 'Add photo', icon: 'photo', touch: true },
  ],
];

/** The rows of `design-system/components/Badge/preview.html`, one list per `cr-stage`, in its order. */
export const badgePreviewRows: readonly (readonly BadgeProps[])[] = [
  [
    { status: 'open', label: 'Open', icon: 'status-open' },
    { status: 'reserved', label: 'Reserved', icon: 'status-reserved' },
    { status: 'good', label: 'Resolved', icon: 'status-resolved' },
    { status: 'good', label: 'Passed', icon: 'check' },
    { status: 'danger', label: 'Failed', icon: 'status-fail' },
    { status: 'danger', label: 'Clash', icon: 'warning' },
  ],
  [
    { status: 'neutral', label: 'Draft', icon: 'unlock' },
    { status: 'good', label: 'Released', icon: 'lock' },
    { status: 'neutral', label: 'Cut to fit' },
    { status: 'neutral', label: 'Must' },
  ],
];

export const buttonVariants: readonly ButtonVariant[] = ['primary', 'secondary', 'quiet', 'danger'];

const sample: { readonly [V in ButtonVariant]: { label: string; icon: IconName } } = {
  primary: { label: 'Release plan', icon: 'lock' },
  secondary: { label: 'Export pack', icon: 'export' },
  quiet: { label: 'Undo change', icon: 'undo' },
  danger: { label: 'Delete design', icon: 'delete' },
};

export type ButtonCase = { readonly name: string; readonly props: ButtonProps };

/** Every Button the README describes: each variant, with and without an icon, at the desk and touch size, enabled and disabled. */
export function everyButton(): ButtonCase[] {
  return buttonVariants.flatMap((variant) =>
    [false, true].flatMap((touch) =>
      [false, true].flatMap((withIcon) =>
        [false, true].map((disabled) => ({
          name: [
            variant,
            touch ? 'touch' : 'desk',
            withIcon ? 'icon' : 'no icon',
            disabled ? 'disabled' : 'enabled',
          ].join(', '),
          props: {
            variant,
            label: sample[variant].label,
            ...(withIcon ? { icon: sample[variant].icon } : {}),
            touch,
            disabled,
          },
        })),
      ),
    ),
  );
}
