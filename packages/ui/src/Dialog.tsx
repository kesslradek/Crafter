import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './Button.tsx';
import type { IconName } from './generated/icons.tsx';
import { IconButton } from './IconButton.tsx';
import { cx, Text } from './Text.tsx';

export type DialogProps = {
  /** Prefix of the title's and the body's ids (`<id>-title`, `<id>-desc`), unique in the page. */
  id: string;
  /** A question that names the thing: "Delete the record of P-027, Cable gripper 3?" */
  title: string;
  /** What will happen and what will not, in `body`: the one paragraph `aria-describedby` names. */
  children: ReactNode;
  /**
   * What the decision needs beyond that sentence, after it in the body: a table of what will be
   * written, a choice, the steps, a notice. `cr-dialog-body` is a column with `space-4` between
   * its blocks. Without it the markup is the preview's.
   */
  details?: ReactNode;
  /** The quiet Cancel. */
  cancel: { label: string };
  /**
   * The confirming action, last. `primary` for a write that can be undone or repeated;
   * `danger` for a deletion.
   */
  confirm: {
    variant: 'primary' | 'danger';
    label: string;
    icon?: IconName;
    /** While the write runs. */
    disabled?: boolean;
    onClick: () => void;
  };
  /** The close button's own label: "Close without writing". */
  closeLabel: string;
  /** Cancel, the close button and Escape all call this. */
  onClose: () => void;
  /**
   * Keep the scrim inside the nearest positioned box (`cr-scrim-contained`) instead of the
   * window, for a specimen, with the preview's `space-5` padding. Focus is then not moved or trapped.
   */
  contained?: boolean;
};

/** A contained scrim's padding, as the Dialog preview draws its specimens (`style="padding:var(--space-5)"`). */
const containedPadding = { padding: 'var(--space-5)' } as const;

const focusable =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Asks for one decision over the page: the design system's Dialog, on a scrim. While it is
 * open, focus starts on its first control and stays inside it (Tab and Shift+Tab wrap);
 * Escape closes it; on close, focus goes back to the element that had it before.
 */
export function Dialog({
  id,
  title,
  children,
  details,
  cancel,
  confirm,
  closeLabel,
  onClose,
  contained = false,
}: DialogProps) {
  const box = useRef<HTMLDivElement>(null);
  // The latest onClose, so the key handler need not be re-bound when the caller re-renders.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = box.current;
    if (contained || dialog === null) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const controls = () => [...dialog.querySelectorAll<HTMLElement>(focusable)];
    controls()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const all = controls();
      const first = all[0];
      const last = all[all.length - 1];
      if (first === undefined || last === undefined) return;
      const inside = document.activeElement instanceof Node && dialog.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [contained]);

  return (
    <div
      className={cx('cr-scrim', contained && 'cr-scrim-contained')}
      style={contained ? containedPadding : undefined}
    >
      <div
        ref={box}
        className="cr-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
      >
        <div className="cr-dialog-head">
          <Text style="title" as="h3" id={`${id}-title`}>
            {title}
          </Text>
          <IconButton icon="close" label={closeLabel} onClick={onClose} />
        </div>
        <div className="cr-dialog-body">
          <Text style="body" as="p" id={`${id}-desc`}>
            {children}
          </Text>
          {details}
        </div>
        <div className="cr-dialog-foot">
          <Button variant="quiet" label={cancel.label} onClick={onClose} />
          <Button
            variant={confirm.variant}
            label={confirm.label}
            {...(confirm.icon === undefined ? {} : { icon: confirm.icon })}
            {...(confirm.disabled === true ? { disabled: true } : {})}
            onClick={confirm.onClick}
          />
        </div>
      </div>
    </div>
  );
}
