import { Badge } from './Badge.tsx';
import { Link } from './Link.tsx';
import { cx, Text } from './Text.tsx';

export type MissingValueProps = {
  /** What is missing, as the Open badge's word: "No length", "Not chosen", "Not set". */
  word: string;
  /** Why, in a caption under it. */
  reason: string;
  /** Where Crafter can help: a link that fixes it, ending in "…" when it opens a dialog. */
  fix?: { label: string; onClick: () => void };
};

/** A value a complete row needs and does not have, on screen (`cr-missing`): the Open state, named by what is missing. */
export function MissingValue({ word, reason, fix }: MissingValueProps) {
  return (
    <div className="cr-missing">
      <Badge status="open" icon="status-open" label={word} />
      <Text style="caption" muted>
        {reason}
      </Text>
      {fix === undefined ? null : <Link label={fix.label} size="body" onClick={fix.onClick} />}
    </div>
  );
}

export type PaperMissingValueProps =
  | {
      /** The word, in `body-strong`, over the reason in `caption`, in a dashed `ink` box. */
      word: string;
      reason: string;
      inline?: undefined;
    }
  | {
      /** Inside a sentence or a caption: the word alone, in `body`, on the line (`cr-missing-paper-inline`). */
      word: string;
      inline: true;
      reason?: undefined;
    };

/** A missing value on paper (`cr-missing-paper`): the paper form of Open. Its row's tick box is crossed out. */
export function PaperMissingValue(props: PaperMissingValueProps) {
  return (
    <span className={cx('cr-missing-paper', props.inline === true && 'cr-missing-paper-inline')}>
      {props.inline === true ? (
        <Text style="body">{props.word}</Text>
      ) : (
        <>
          <Text style="body-strong">{props.word}</Text>
          <Text style="caption">{props.reason}</Text>
        </>
      )}
    </span>
  );
}
