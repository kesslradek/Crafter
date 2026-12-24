// The viewer's colours are the design system's part tokens, read from the page's CSS custom
// properties at run time (guidelines 10.3): this file holds no colour value of its own.

export const viewerTokens = {
  part: '--part',
  partSelected: '--part-selected',
  partEdge: '--part-edge',
  surface: '--surface',
} as const;

export type ViewerColours = { readonly [K in keyof typeof viewerTokens]: string };

export type ViewerColoursResult =
  { readonly ok: true; readonly colours: ViewerColours } | { readonly ok: false; readonly message: string };

/** Each token's computed value on the root element, where tokens.css defines them. */
export function readViewerColours(root: Element): ViewerColoursResult {
  const style = getComputedStyle(root);
  const read = (name: string) => style.getPropertyValue(name).trim();
  const colours = {
    part: read(viewerTokens.part),
    partSelected: read(viewerTokens.partSelected),
    partEdge: read(viewerTokens.partEdge),
    surface: read(viewerTokens.surface),
  };
  const missing = Object.entries(viewerTokens)
    .filter(([key]) => colours[key as keyof ViewerColours] === '')
    .map(([, token]) => token);
  if (missing.length > 0) {
    return {
      ok: false,
      message: `The design-system tokens ${missing.join(', ')} are not defined. Check that @crafter/ui/styles.css is loaded.`,
    };
  }
  return { ok: true, colours };
}
