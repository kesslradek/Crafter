import { MarkSlot } from './Mark.tsx';
import { cx, Text } from './Text.tsx';

/** Which way the grain runs on the face drawn: along it, or across it when the length is the shorter side. */
export type GrainDirection = 'along' | 'across';

export type GrainMarkProps =
  | {
      direction: GrainDirection;
      /** The size the grain runs along, with its unit: "473.4 mm". */
      figure: string;
      /** Names the drawing: "Grain along the length". */
      label: string;
      /** On paper: the figure under the drawing (`cr-grainmark-stack`). */
      stacked?: boolean;
      legend?: undefined;
    }
  | {
      direction: GrainDirection;
      /** In a sheet's legend: the drawing alone, unnamed, beside the sentence that explains it. */
      legend: true;
      figure?: undefined;
      label?: undefined;
      stacked?: undefined;
    };

/**
 * Shows which way the grain runs, beside the size it runs along (`cr-grainmark`). Only for a
 * made part whose material is a wood and whose grain is known; otherwise say "Not wood",
 * "Not known", or show the missing value "Not chosen".
 */
export function GrainMark(props: GrainMarkProps) {
  const name = props.direction === 'along' ? 'grain-along' : 'grain-across';
  if (props.legend === true) {
    return (
      <span className="cr-grainmark">
        <MarkSlot className="cr-mark" name={name} />
      </span>
    );
  }
  return (
    <span className={cx('cr-grainmark', props.stacked === true && 'cr-grainmark-stack')}>
      <MarkSlot className="cr-mark" name={name} label={props.label} />
      <Text style="dimension">{props.figure}</Text>
    </span>
  );
}
