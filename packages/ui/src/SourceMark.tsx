import { IconSlot } from './Icon.tsx';
import { Text } from './Text.tsx';

/**
 * Where a size comes from when it is not the part's own box in the model. A size from the box
 * carries no mark, so there is no such case here.
 * - `parameter`: a length read from a named parameter of the model, at every import
 * - `typed`: a length typed in because the model has none; the one size that does not follow the model
 */
export type SourceMarkProps =
  { source: 'parameter'; parameter: string } | { source: 'typed'; parameter?: undefined };

/** The caption line under a size that says where it comes from (`cr-source`), on screen and on paper. */
export function SourceMark(props: SourceMarkProps) {
  switch (props.source) {
    case 'parameter':
      return (
        <span className="cr-source">
          <IconSlot name="dimension" />
          Length only, from parameter <Text style="code">{props.parameter}</Text>
        </span>
      );
    case 'typed':
      return (
        <span className="cr-source">
          <IconSlot name="edit" />
          Typed in, not from the model
        </span>
      );
  }
}
