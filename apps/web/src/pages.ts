/** The pages the client has. No router: the path is matched here. */
import { isDevScreenPath } from './screens/reconcile/dev-paths.ts';

export type Page = 'home' | 'dev-ui' | 'dev-viewer' | 'dev-screen' | 'not-found';

export const devUiPath = '/dev/ui';
export const devViewerPath = '/dev/viewer';

export function pageFor(pathname: string): Page {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (path === '/' || path === '') return 'home';
  if (path === devUiPath) return 'dev-ui';
  if (path === devViewerPath) return 'dev-viewer';
  if (isDevScreenPath(path)) return 'dev-screen';
  return 'not-found';
}
