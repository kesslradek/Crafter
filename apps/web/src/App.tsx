import { useEffect } from 'react';
import { DesignShell } from './app/DesignShell.tsx';
import { followLinksInApp, useAppLocation } from './app/navigation.ts';
import { UiTestPage } from './dev/UiTestPage.tsx';
import { ViewerTestPage } from './dev/ViewerTestPage.tsx';
import { designsPath, devUiPath, devViewerPath, routeFor } from './pages.ts';
import { CutListPage, CutListPrintPage } from './screens/cut-list/index.ts';
import { DesignsPage } from './screens/designs/DesignsPage.tsx';
import { NewDesignPage } from './screens/designs/NewDesignPage.tsx';
import { ModelPage } from './screens/model/ModelPage.tsx';
import { ReconcilePage } from './screens/reconcile/index.ts';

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
          {(design) => <ModelPage design={design} />}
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
      return <ViewerTestPage />;
    case 'not-found':
      return <NotFound pathname={pathname} />;
  }
}
