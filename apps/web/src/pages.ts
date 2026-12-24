/** The pages the client has. No router: the path is matched here. */
export type Page = 'home' | 'dev-ui' | 'dev-viewer' | 'not-found';

export const devUiPath = '/dev/ui';
export const devViewerPath = '/dev/viewer';

export function pageFor(pathname: string): Page {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (path === '/' || path === '') return 'home';
  if (path === devUiPath) return 'dev-ui';
  if (path === devViewerPath) return 'dev-viewer';
  return 'not-found';
}
