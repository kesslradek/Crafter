import type { ReactNode } from 'react';
import { DraftMark } from './DraftMark.tsx';
import { Legend, type LegendProps } from './Legend.tsx';
import { Text } from './Text.tsx';
import { TitleBlock, type TitleBlockProps } from './TitleBlock.tsx';

export type SheetHeadProps = {
  /** The document, in `title`: "Cut list". */
  document: string;
  /** The design's name, code, revision and sheet ("1 of 2"), so a torn sheet is still traceable from its top half. */
  design: string;
  code: string;
  revision: string;
  sheet: string;
  /** While the revision is not released: the draft mark's sentence. */
  draft?: string;
};

/** The gap between the document's name and the line under it, as the Sheet and DraftMark previews set it inline. */
const sheetTitleGap = { gap: 'var(--space-1)' } as const;

/** The head of a printed sheet (`cr-sheet-head`): the document and what it is of, with the draft mark at the right. */
export function SheetHead({ document, design, code, revision, sheet, draft }: SheetHeadProps) {
  return (
    <header className="cr-sheet-head">
      <div className="cr-val" style={sheetTitleGap}>
        <Text style="title" as="h1">
          {document}
        </Text>
        <Text style="body" as="p">
          {design} · <Text style="code-md">{code}</Text> · revision <Text style="code-md">{revision}</Text> ·
          sheet <Text style="code-md">{sheet}</Text>
        </Text>
      </div>
      {draft === undefined ? null : <DraftMark>{draft}</DraftMark>}
    </header>
  );
}

export type SheetProps = {
  head: SheetHeadProps;
  /** What holds for the whole sheet, each a span of type-styled text: the target moisture content, how sizes are written. */
  facts?: readonly ReactNode[];
  /** The paper tables: a `PaperTableHeader`, then one `PaperTable` per material. */
  children: ReactNode;
  legend: LegendProps;
  titleBlock: TitleBlockProps;
};

/**
 * A printed sheet of the plan, A4 landscape (`cr-sheet`): head, facts, body, and a foot with
 * the legend at the left and the title block at the right. Borders and strokes only.
 */
export function Sheet({ head, facts = [], children, legend, titleBlock }: SheetProps) {
  return (
    <div className="cr-sheet">
      <SheetHead {...head} />
      {facts.length === 0 ? null : (
        <p className="cr-sheet-facts">
          {facts.map((fact, i) => (
            <span key={i}>{fact}</span>
          ))}
        </p>
      )}
      <div className="cr-sheet-body">{children}</div>
      <footer className="cr-sheet-foot">
        <Legend {...legend} />
        <TitleBlock {...titleBlock} />
      </footer>
    </div>
  );
}
