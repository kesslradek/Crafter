import { cx, typeClass } from './Text.tsx';

/** The type style a link keeps when it stands alone; inside a sentence it takes the sentence's. */
export type LinkSize = 'body' | 'caption';

export type LinkProps = {
  /** Where it goes or what it does, ending in "…" when it opens a dialog or a picker. */
  label: string;
  size?: LinkSize;
} & (
  | {
      /** A place: an `<a class="cr-link">`. */
      href: string;
      onClick?: undefined;
    }
  | {
      href?: undefined;
      /** One small action: a `<button class="cr-link">` that reads as a link. */
      onClick: () => void;
    }
);

/** Text that goes somewhere or does one small thing: the design system's Link. */
export function Link(props: LinkProps) {
  const className = cx('cr-link', props.size !== undefined && typeClass(props.size));
  if (props.href !== undefined) {
    return (
      <a className={className} href={props.href}>
        {props.label}
      </a>
    );
  }
  return (
    <button className={className} type="button" onClick={props.onClick}>
      {props.label}
    </button>
  );
}
