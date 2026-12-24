export type TooltipProps = {
  /** The action's name, the same words as its button's `aria-label`. */
  label: string;
  /** One key, shown in `cr-kbd`. */
  shortcut?: string;
  /** For `aria-describedby` on the button it names. */
  id?: string;
};

/**
 * The tooltip's face (`cr-tip`): an `ink` block naming an icon button. The design system
 * draws the face only; it gives no position or show-and-hide rule, so placing it next to
 * its button on hover and focus is the screen's job.
 */
export function Tooltip({ label, shortcut, id }: TooltipProps) {
  return (
    <span className="cr-tip" role="tooltip" id={id}>
      {label}
      {shortcut === undefined ? null : (
        <>
          {' '}
          <span className="cr-kbd">{shortcut}</span>
        </>
      )}
    </span>
  );
}
