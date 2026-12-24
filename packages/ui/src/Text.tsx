import type { ReactNode } from 'react';

/** The type styles of tokens.json, each a `cr-t-<name>` class in bundle.css. A test pins the list. */
export const typeStyles = [
  'display',
  'title',
  'heading',
  'body',
  'body-strong',
  'label',
  'caption',
  'overline',
  'dimension-lg',
  'dimension',
  'code',
  'code-md',
  'code-lg',
] as const;

export type TypeStyle = (typeof typeStyles)[number];

/** Joins class names, leaving out the ones that are switched off. */
export const cx = (...names: readonly (string | false | undefined)[]): string =>
  names.filter((name): name is string => typeof name === 'string' && name !== '').join(' ');

export const typeClass = (style: TypeStyle): string => `cr-t-${style}`;

export type TextElement = 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'div' | 'legend';

export type TextProps = {
  /** The type style: `cr-t-<style>`. */
  style: TypeStyle;
  /** `ink-muted` (`cr-muted`). */
  muted?: boolean;
  /** The element; `span` unless it is a paragraph or a heading. */
  as?: TextElement;
  id?: string;
  children: ReactNode;
};

/** Text in one of the design system's type styles: `<span class="cr-t-code cr-muted">`. */
export function Text({ style, muted = false, as: Element = 'span', id, children }: TextProps) {
  return (
    <Element className={cx(typeClass(style), muted && 'cr-muted')} id={id}>
      {children}
    </Element>
  );
}

/** A value with a note under it (`cr-val`): the value, then its note, stacked. */
export function ValueStack({ children }: { children: ReactNode }) {
  return <div className="cr-val">{children}</div>;
}

/** Fills the free space in a row (`cr-grow`). */
export function Grow() {
  return <span className="cr-grow"></span>;
}
