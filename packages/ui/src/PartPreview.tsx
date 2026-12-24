import { IconButton, Toolbar } from './IconButton.tsx';
import { Text, ValueStack } from './Text.tsx';
import type { ReactNode } from 'react';

export type PartPreviewProps =
  | {
      /** Names the part for screen readers: "Ring segment 2 on its own". */
      label: string;
      /** The part alone, in `part` with `part-edge` edges: an SVG, or the app's 3D canvas. */
      children: ReactNode;
      onReset: () => void;
      onFit: () => void;
      /** At the bottom left; says that the preview turns on its own. */
      caption: string;
      missing?: undefined;
    }
  | {
      /** A part whose geometry is missing: a sentence instead of a drawing, never an empty frame. */
      missing: { title: string; reason: string };
      label?: undefined;
      children?: undefined;
      onReset?: undefined;
      onFit?: undefined;
      caption?: undefined;
    };

/** The selected part on its own, at the top of the part panel (`cr-preview`), with its own two tools. */
export function PartPreview(props: PartPreviewProps) {
  if (props.missing !== undefined) {
    return (
      <div className="cr-preview" style={startAligned}>
        <ValueStack>
          <Text style="body-strong">{props.missing.title}</Text>
          <Text style="caption" muted>
            {props.missing.reason}
          </Text>
        </ValueStack>
      </div>
    );
  }
  return (
    <figure className="cr-preview" aria-label={props.label}>
      {props.children}
      <div className="cr-preview-tools">
        <Toolbar label="Preview">
          <IconButton icon="rotate" label="Reset preview" onClick={props.onReset} />
          <IconButton icon="zoom-fit" label="Fit part" onClick={props.onFit} />
        </Toolbar>
      </div>
      <figcaption className="cr-preview-foot cr-t-caption cr-muted">{props.caption}</figcaption>
    </figure>
  );
}

/** The sentence sits at the start of the frame, as the preview draws it (`justify-content:flex-start`, inline there). */
const startAligned = { justifyContent: 'flex-start' } as const;
