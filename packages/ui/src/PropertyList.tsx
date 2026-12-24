import type { ReactNode } from 'react';

/**
 * How a value cell is set, as a class on its `<dd>`:
 * - `code`: an ID or object name (`cr-t-code`)
 * - `dimension`: a figure with its unit (`cr-t-dimension`)
 * - `missing`: an empty value, said in words ("Not set"), `ink-muted` (`cr-t-body cr-muted`)
 * - `plain`: no class; the value brings its own markup (a `ValueStack`, a label)
 */
export type PropertyKind = 'code' | 'dimension' | 'missing' | 'plain';

export type Property = {
  /** The field's name: "Finished size". */
  readonly term: string;
  readonly kind: PropertyKind;
  /** For `missing`, the words that say what is missing; never a dash or a blank. */
  readonly value: ReactNode;
};

const valueClass = (kind: PropertyKind): string | undefined => {
  switch (kind) {
    case 'code':
      return 'cr-t-code';
    case 'dimension':
      return 'cr-t-dimension';
    case 'missing':
      return 'cr-t-body cr-muted';
    case 'plain':
      return undefined;
  }
};

/** One record's fields and values, two columns wide: the design system's PropertyList (`dl.cr-props`). */
export function PropertyList({ items }: { items: readonly Property[] }) {
  return (
    <dl className="cr-props">
      {items.map((item) => [
        <dt key={`${item.term}-t`}>{item.term}</dt>,
        <dd key={`${item.term}-d`} className={valueClass(item.kind)}>
          {item.value}
        </dd>,
      ])}
    </dl>
  );
}

/** A value made of marks and words on one line (`cr-val-row`), such as a pictogram and a material. */
export function ValueRow({ children }: { children: ReactNode }) {
  return <span className="cr-val-row cr-t-body">{children}</span>;
}
