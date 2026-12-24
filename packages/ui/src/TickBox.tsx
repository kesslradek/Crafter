import { MarkSlot } from './Mark.tsx';

export type TickBoxProps = {
  /** An incomplete row's box, crossed out: it cannot be ticked, so the row is not cut from this print. */
  crossed?: boolean;
  /** Names the box: "Box to tick when cut". Leave it out only in a legend, where the sentence beside it says it. */
  label?: string;
};

/** A box to tick by hand on paper, one per row of a cut list (`cr-tick`). On screen it is a checkbox. */
export function TickBox({ crossed = false, label }: TickBoxProps) {
  return (
    <MarkSlot
      className="cr-tick"
      name={crossed ? 'tick-crossed' : 'tick'}
      {...(label === undefined ? {} : { label })}
    />
  );
}
