// The development routes' paths (see DevRoutes.tsx), apart from the page so that `pages.ts` loads no component.
export const devReconcilePrefix = '/dev/reconcile/';
export const devCutListPrefix = '/dev/cut-list/';

/** Whether a path is one of the development routes of the reconcile and cut-list pages. */
export const isDevScreenPath = (path: string): boolean =>
  path.startsWith(devReconcilePrefix) || path.startsWith(devCutListPrefix);
