// Stand-ins for the reconcile screen and the cut list, which are built on another branch
// (roadmap V1.7, V1.10). When the branches meet, this file becomes three re-exports:
//
//   export { ReconcilePage } from '../screens/reconcile/index.ts';
//   export { CutListPage, CutListPrintPage } from '../screens/cut-list/index.ts';
//
// Each takes the design's code; the router puts the first two inside the design's shell.
import { Notice } from '@crafter/ui';

function Pending({ screen, code }: { screen: string; code: string }) {
  return (
    <Notice tone="quiet" title="This screen is being built" icon="placeholder">
      {`The ${screen} of ${code} is not in this build yet. Use the Model destination meanwhile.`}
    </Notice>
  );
}

export function ReconcilePage({ code }: { code: string }) {
  return <Pending screen="reconcile screen" code={code} />;
}

export function CutListPage({ code }: { code: string }) {
  return <Pending screen="cut list" code={code} />;
}

export function CutListPrintPage({ code }: { code: string }) {
  return (
    <main className="app-page">
      <Pending screen="printed cut list" code={code} />
    </main>
  );
}
