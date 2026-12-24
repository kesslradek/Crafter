import type { ReactNode } from 'react';
import { GrainMark } from './GrainMark.tsx';
import { TickBox } from './TickBox.tsx';

export type LegendProps = {
  /** The marks the sheet shows; only those are explained. */
  marks: { tick: boolean; crossed: boolean; grain: boolean };
  /** The import the sizes come from: the model file's name and the import's date and time. */
  modelFile: string;
  /** Text, or an element that keeps "2026-12-24 22:15" on one line in a narrow legend. */
  importedAt: ReactNode;
};

/** What a sheet's marks mean and where its sizes come from (`cr-legend`), at the bottom left of the sheet. */
export function Legend({ marks, modelFile, importedAt }: LegendProps) {
  return (
    <ul className="cr-legend">
      {marks.tick ? (
        <li>
          <TickBox />
          Tick when the pieces of the row are cut.
        </li>
      ) : null}
      {marks.crossed ? (
        <li>
          <TickBox crossed />
          Incomplete: do not cut. What is missing is in a dashed box.
        </li>
      ) : null}
      {marks.grain ? (
        <li>
          <GrainMark direction="along" legend />
          The grain runs along the size printed under the arrow.
        </li>
      ) : null}
      <li>
        Sizes from {modelFile} as imported on {importedAt}.
      </li>
    </ul>
  );
}
