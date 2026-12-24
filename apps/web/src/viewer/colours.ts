// The viewer's paints are the design system's tokens, read from the page's CSS custom properties
// at run time through `readViewerColours` of @crafter/ui (guidelines 10.3): this file holds no
// colour value of its own.
import { readViewerColours, type ViewerColours } from '@crafter/ui';

export type ViewerColoursResult =
  { readonly ok: true; readonly colours: ViewerColours } | { readonly ok: false; readonly message: string };

/** Each token's computed value on the root element, where tokens.css defines them. */
export function readPageViewerColours(root: Element): ViewerColoursResult {
  const style = getComputedStyle(root);
  try {
    return { ok: true, colours: readViewerColours((name) => style.getPropertyValue(name)) };
  } catch (error) {
    return {
      ok: false,
      message: `${error instanceof Error ? error.message : String(error)}. Check that @crafter/ui/styles.css is loaded.`,
    };
  }
}
