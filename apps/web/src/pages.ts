// The client's pages, matched from the path. No router library: the table is here, the history
// handling in `app/navigation.ts`. Every page has its own URL, so a reload or the back button
// lands on the same page.
import { designCodePattern } from '@crafter/schema/closed-sets';

export type Route =
  | { readonly page: 'designs' }
  | { readonly page: 'new-design' }
  | { readonly page: 'model'; readonly code: string }
  | { readonly page: 'reconcile'; readonly code: string }
  | { readonly page: 'cut-list'; readonly code: string }
  | { readonly page: 'cut-list-print'; readonly code: string }
  | { readonly page: 'dev-ui' }
  | { readonly page: 'dev-viewer' }
  | { readonly page: 'not-found' };

export type Page = Route['page'];

export const devUiPath = '/dev/ui';
export const devViewerPath = '/dev/viewer';
export const designsPath = '/designs';
export const newDesignPath = '/designs/new';

export const designPath = (code: string) => `/designs/${encodeURIComponent(code)}`;
export const reconcilePath = (code: string) => `${designPath(code)}/reconcile`;
export const cutListPath = (code: string) => `${designPath(code)}/cut-list`;
export const cutListPrintPath = (code: string) => `${cutListPath(code)}/print`;

/**
 * The address parameter that names the selected part, `?part=P-002`. The model view and the cut
 * list both read it on arrival and keep it up to date, so a link from one selects the same part in
 * the other, and a reload keeps the selection (FR-55).
 */
export const partParam = 'part';
const withPart = (href: string, partCode: string) => `${href}?${partParam}=${encodeURIComponent(partCode)}`;
export const modelPartPath = (code: string, partCode: string) => withPart(designPath(code), partCode);
export const cutListPartPath = (code: string, partCode: string) => withPart(cutListPath(code), partCode);

/** The design screens' three destinations (Shell), in their order. */
export type Destination = 'model' | 'reconcile' | 'cut-list';

export function routeFor(pathname: string): Route {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (path === '/' || path === '' || path === designsPath) return { page: 'designs' };
  if (path === newDesignPath) return { page: 'new-design' };
  if (path === devUiPath) return { page: 'dev-ui' };
  if (path === devViewerPath) return { page: 'dev-viewer' };
  const [first, code, ...rest] = path.slice(1).split('/');
  if (first !== 'designs' || code === undefined) return { page: 'not-found' };
  let decoded: string;
  try {
    decoded = decodeURIComponent(code);
  } catch {
    return { page: 'not-found' };
  }
  if (!designCodePattern.test(decoded)) return { page: 'not-found' };
  const tail = rest.join('/');
  if (tail === '') return { page: 'model', code: decoded };
  if (tail === 'reconcile') return { page: 'reconcile', code: decoded };
  if (tail === 'cut-list') return { page: 'cut-list', code: decoded };
  if (tail === 'cut-list/print') return { page: 'cut-list-print', code: decoded };
  return { page: 'not-found' };
}

/** The page's name only, for code that does not need the design's code. */
export const pageFor = (pathname: string): Page => routeFor(pathname).page;
