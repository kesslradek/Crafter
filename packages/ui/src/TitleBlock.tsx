import type { ReactNode } from 'react';
import { Text } from './Text.tsx';

/** The revision's state in the title block: Draft (with "Incomplete" when rows are crossed out), or released. */
export type TitleBlockStatus = { draft: true; incomplete: boolean } | { draft: false; word: string };

export type TitleBlockProps = {
  /** Row 1, in this order: the design's name, its code, the revision, "1 of 2". */
  design: string;
  code: string;
  revision: string;
  sheet: string;
  /** Row 2, in this order: the document ("Cut list"), the status, the issue date and time (ISO 8601), the author, the units, the general tolerance. */
  document: string;
  status: TitleBlockStatus;
  issued: string;
  author: string;
  units: string;
  /** "Not stated yet" until it is decided: every field is filled. */
  tolerance: string;
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="cr-tb">
      <span className="cr-tb-label">{label}</span>
      {children}
    </div>
  );
}

/**
 * The block at the bottom right of every printed sheet (`cr-titleblock`): the ten fields of
 * FR-01 and ISO 7200 in the fixed order the block's rules depend on, so they are props, not children.
 */
export function TitleBlock(props: TitleBlockProps) {
  return (
    <div className="cr-titleblock" role="group" aria-label="Title block">
      <Field label="Design">
        <span className="cr-tb-word">{props.design}</span>
      </Field>
      <Field label="Code">
        <Text style="code-lg">{props.code}</Text>
      </Field>
      <Field label="Revision">
        <Text style="code-lg">{props.revision}</Text>
      </Field>
      <Field label="Sheet">
        <Text style="code-lg">{props.sheet}</Text>
      </Field>
      <Field label="Document">
        <Text style="body">{props.document}</Text>
      </Field>
      <Field label="Status">
        {props.status.draft ? (
          <>
            <span className="cr-tb-draft">Draft</span>
            {props.status.incomplete ? <Text style="caption">Incomplete</Text> : null}
          </>
        ) : (
          <Text style="body">{props.status.word}</Text>
        )}
      </Field>
      <Field label="Issue date">
        <Text style="dimension">{props.issued}</Text>
      </Field>
      <Field label="Author">
        <Text style="body">{props.author}</Text>
      </Field>
      <Field label="Units">
        <Text style="dimension">{props.units}</Text>
      </Field>
      <Field label="General tolerance">
        <Text style="body">{props.tolerance}</Text>
      </Field>
    </div>
  );
}
