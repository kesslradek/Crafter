import type { CSSProperties, ReactNode } from 'react';
import { Button } from './Button.tsx';
import { IconButton, Toolbar, type IconButtonProps } from './IconButton.tsx';
import { Text } from './Text.tsx';

export type ViewerFrameProps = {
  /** The drawing: an SVG in `cr-vw` paints, or the 3D canvas, which the app owns. At most `width-drawing` wide. */
  children: ReactNode;
  /** The two tools at the top right. */
  onReset: () => void;
  onFit: () => void;
  /** More tools after them, in the same toolbar. */
  tools?: readonly IconButtonProps[];
  /** A notice at the top left (`cr-viewer-note`). */
  note?: ReactNode;
  /**
   * A line in the foot, before the hint, about what the drawing leaves out: "2 parts are hidden"
   * with the action that brings them back. The app gives it its own row of the foot.
   */
  status?: ReactNode;
  /** The one-line hint at the bottom left: "Drag to turn, scroll to zoom, click a part to select it." */
  hint: string;
  /** Once something is selected: "Clear selection" at the bottom right. */
  onClearSelection?: () => void;
  /** The frame's height, as a CSS length made of tokens; `height-viewer` otherwise. */
  height?: string;
};

/**
 * The frame the model is drawn in (`cr-viewer`): a `surface` ground, the toolbar at the top
 * right, an optional notice at the top left and the foot with the hint. Not the 3D canvas itself.
 */
export function ViewerFrame({
  children,
  onReset,
  onFit,
  tools = [],
  note,
  status,
  hint,
  onClearSelection,
  height,
}: ViewerFrameProps) {
  const style: CSSProperties | undefined = height === undefined ? undefined : { height };
  return (
    <div className="cr-viewer" style={style}>
      <div className="cr-viewer-draw">{children}</div>
      <div className="cr-viewer-tools">
        <Toolbar label="View">
          <IconButton icon="rotate" label="Reset view" onClick={onReset} />
          <IconButton icon="zoom-fit" label="Fit model" onClick={onFit} />
          {tools.map((tool) => (
            <IconButton key={tool.label} {...tool} />
          ))}
        </Toolbar>
      </div>
      {note === undefined ? null : <div className="cr-viewer-note">{note}</div>}
      <div className="cr-viewer-foot">
        {status}
        <Text style="caption" muted as="p">
          {hint}
        </Text>
        {onClearSelection === undefined ? null : (
          <Button variant="quiet" label="Clear selection" onClick={onClearSelection} />
        )}
      </div>
    </div>
  );
}

/**
 * The paints of a drawing in SVG, each a `cr-vw-<paint>` class of bundle.css:
 * faces (`face`, `face-sel`, `face-dim`, `face-match`), edges (`edge`, `edge-dim`), a thin part
 * drawn as a line (`line`, `line-sel`, `line-dim`), a selected part hidden inside others
 * (`through`), holes (`hole`, `hole-dim`), outlines without a fill (`placeholder`, `unlinked`)
 * and dimensions (`dimline`, `dimline-sel`, `dimtext`).
 */
export const viewerPaints = [
  'face',
  'face-sel',
  'face-dim',
  'face-match',
  'edge',
  'edge-dim',
  'line',
  'line-sel',
  'line-dim',
  'through',
  'hole',
  'hole-dim',
  'placeholder',
  'unlinked',
  'dimline',
  'dimline-sel',
  'dimtext',
] as const;

export type ViewerPaint = (typeof viewerPaints)[number];

/** The class of a paint, for a path in a `cr-vw` drawing. */
export const paintClass = (paint: ViewerPaint): string => `cr-vw-${paint}`;

/**
 * The tokens the 3D renderer paints with, by the state of what it draws (Viewer README's
 * table). Colours are token names; widths are size tokens in CSS pixels.
 */
export const viewerTokens = {
  /** A part at rest, a selected part, every other part while one is selected, a part of the same shape. */
  face: { rest: 'part', selected: 'part-selected', dim: 'part-dim', match: 'part-match' },
  edge: { rest: 'part-edge', dim: 'part-edge-dim' },
  /** Drawn through what hides it, when the selection is inside other parts. */
  through: 'part-selected',
  /** Placeholders and solids with no ID: dashed, never filled. */
  outline: 'accent-text',
  dimline: { rest: 'ink-muted', selected: 'accent' },
  width: { seam: 'viewer-seam', edge: 'border-thin', line: 'viewer-line', selected: 'viewer-line-selected' },
} as const;

export type ViewerColours = {
  readonly face: {
    readonly rest: string;
    readonly selected: string;
    readonly dim: string;
    readonly match: string;
  };
  readonly edge: { readonly rest: string; readonly dim: string };
  readonly through: string;
  readonly outline: string;
  readonly dimline: { readonly rest: string; readonly selected: string };
  /** In CSS pixels. */
  readonly width: {
    readonly seam: number;
    readonly edge: number;
    readonly line: number;
    readonly selected: number;
  };
};

/**
 * Reads the viewer's paints from the page's custom properties at run time, so a renderer
 * holds no colour of its own. `read` returns a property's value: pass
 * `(name) => getComputedStyle(document.documentElement).getPropertyValue(name)`. A missing
 * token or a width that is not in pixels throws instead of drawing in a guessed colour.
 */
export function readViewerColours(read: (property: string) => string): ViewerColours {
  const colour = (token: string): string => {
    const value = read(`--${token}`).trim();
    if (value === '') throw new Error(`The token --${token} is not defined on this page`);
    return value;
  };
  const pixels = (token: string): number => {
    const value = colour(token);
    // A production build drops the leading zero of a fraction (the seam width).
    const match = /^(\d*\.?\d+)px$/.exec(value);
    if (match?.[1] === undefined) throw new Error(`The token --${token} is not a size in pixels: ${value}`);
    return Number(match[1]);
  };
  const t = viewerTokens;
  return {
    face: {
      rest: colour(t.face.rest),
      selected: colour(t.face.selected),
      dim: colour(t.face.dim),
      match: colour(t.face.match),
    },
    edge: { rest: colour(t.edge.rest), dim: colour(t.edge.dim) },
    through: colour(t.through),
    outline: colour(t.outline),
    dimline: { rest: colour(t.dimline.rest), selected: colour(t.dimline.selected) },
    width: {
      seam: pixels(t.width.seam),
      edge: pixels(t.width.edge),
      line: pixels(t.width.line),
      selected: pixels(t.width.selected),
    },
  };
}
