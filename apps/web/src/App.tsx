import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { DesignShell } from './app/DesignShell.tsx';
import { followLinksInApp, useAppLocation } from './app/navigation.ts';
import { UiTestPage } from './dev/UiTestPage.tsx';
import { designsPath, devUiPath, devViewerPath, routeFor } from './pages.ts';
import { CutListPage, CutListPrintPage } from './screens/cut-list/index.ts';
import { DesignsPage } from './screens/designs/DesignsPage.tsx';
import { NewDesignPage } from './screens/designs/NewDesignPage.tsx';
import { ReconcilePage } from './screens/reconcile/index.ts';

// The model view and the viewer test page carry three.js, the heaviest part of the client: they
// are loaded when first opened, as their own chunks of the build, so the other pages do not wait
// for it.
const ModelPage = lazy(() =>
  import('./screens/model/ModelPage.tsx').then((module) => ({ default: module.ModelPage })),
);
const ViewerTestPage = lazy(() =>
  import('./dev/ViewerTestPage.tsx').then((module) => ({ default: module.ViewerTestPage })),
);

function Loading({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <p className="cr-t-body cr-muted" role="status">
          Loading the 3D view.
        </p>
      }
    >
      {children}
    </Suspense>
  );
}

function NotFound({ pathname }: { pathname: string }) {
  return (
    <main className="app-placeholder">
      <p className="app-name cr-t-title">Crafter</p>
      <p>{`There is no page at ${pathname}.`}</p>
      <p>
        <a className="app-link" href={designsPath}>
          Open the list of designs
        </a>
      </p>
      <p>
        <a className="app-link" href={devUiPath}>
          Open the component test page
        </a>
      </p>
      <p>
        <a className="app-link" href={devViewerPath}>
          Open the viewer test page
        </a>
      </p>
    </main>
  );
}

/** The page for a path. `pathname` is for rendering outside a browser (tests); the browser's wins. */
export function App({ pathname: initialPathname }: { pathname: string }) {
  const { pathname } = useAppLocation(initialPathname);
  useEffect(() => followLinksInApp(document), []);
  const route = routeFor(pathname);
  switch (route.page) {
    case 'designs':
      return <DesignsPage />;
    case 'new-design':
      return <NewDesignPage />;
    case 'model':
      return (
        <DesignShell key={route.code} code={route.code} current="model">
          {(design) => (
            <Loading>
              <ModelPage design={design} />
            </Loading>
          )}
        </DesignShell>
      );
    case 'reconcile':
      return (
        <DesignShell key={route.code} code={route.code} current="reconcile">
          {() => <ReconcilePage designCode={route.code} />}
        </DesignShell>
      );
    case 'cut-list':
      return (
        <DesignShell key={route.code} code={route.code} current="cut-list">
          {() => <CutListPage designCode={route.code} />}
        </DesignShell>
      );
    case 'cut-list-print':
      return <CutListPrintPage designCode={route.code} />;
    case 'dev-ui':
      return <UiTestPage />;
    case 'dev-viewer':
      return (
        <Loading>
          <ViewerTestPage />
        </Loading>
      );
    case 'not-found':
      return <NotFound pathname={pathname} />;
  }
}
