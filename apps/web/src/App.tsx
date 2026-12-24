import { UiTestPage } from './dev/UiTestPage.tsx';
import { ViewerTestPage } from './dev/ViewerTestPage.tsx';
import { devUiPath, devViewerPath, pageFor } from './pages.ts';
import { DevScreen } from './screens/reconcile/DevRoutes.tsx';

function Placeholder({ message }: { message: string }) {
  return (
    <main className="app-placeholder">
      <p className="app-name cr-t-title">Crafter</p>
      <p>{message}</p>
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

export function App({ pathname }: { pathname: string }) {
  const page = pageFor(pathname);
  switch (page) {
    case 'home':
      return <Placeholder message="Nothing is built here yet." />;
    case 'dev-ui':
      return <UiTestPage />;
    case 'dev-viewer':
      return <ViewerTestPage />;
    case 'dev-screen':
      return <DevScreen pathname={pathname} />;
    case 'not-found':
      return <Placeholder message={`There is no page at ${pathname}.`} />;
  }
}
