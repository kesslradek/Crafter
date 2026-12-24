// The component test page (roadmap P0.7), at /dev/ui. Each section puts the design
// system's own preview next to the React components that must look the same.

import './ui-test-page.css';
import { Badge, Button, type ButtonVariant } from '@crafter/ui';
import { badgePreviewRows, buttonPreviewRows, buttonVariants, everyButton } from '@crafter/ui/specimens';
import badgePreview from '@crafter/ui/design-system/components/Badge/preview.html?raw';
import buttonPreview from '@crafter/ui/design-system/components/Button/preview.html?raw';
import type { ReactNode } from 'react';
import { PreviewFrame } from './PreviewFrame.tsx';

const variantName = (variant: ButtonVariant): string => {
  switch (variant) {
    case 'primary':
      return 'Primary';
    case 'secondary':
      return 'Secondary';
    case 'quiet':
      return 'Quiet';
    case 'danger':
      return 'Danger';
  }
};

function Compare({
  name,
  previewHtml,
  children,
}: {
  name: string;
  previewHtml: string;
  children: ReactNode;
}) {
  return (
    <div className="dev-compare">
      <div>
        <p className="dev-overline cr-t-overline">Preview</p>
        <PreviewFrame title={`${name} preview from the design system`} previewHtml={previewHtml} />
      </div>
      <div>
        <p className="dev-overline cr-t-overline">React</p>
        {children}
      </div>
    </div>
  );
}

/** Rows laid out as the previews lay them out: one `cr-stage` per row, the later ones without top padding. */
function Rows({ rows }: { rows: readonly ReactNode[][] }) {
  return rows.map((row, r) => (
    <div key={r} className={r === 0 ? 'cr-stage' : 'cr-stage dev-stage-next'}>
      {row}
    </div>
  ));
}

function EveryButton() {
  const cases = everyButton();
  return buttonVariants.flatMap((variant) =>
    [false, true].map((touch) => {
      const row = cases.filter((c) => c.props.variant === variant && (c.props.touch ?? false) === touch);
      const name = `${variantName(variant)}, ${touch ? 'touch size' : 'desk size'}`;
      return (
        <div key={name}>
          <p className="dev-caption cr-t-caption">
            {name}: plain, disabled, with icon, with icon and disabled
          </p>
          <div className="cr-stage dev-stage-flush">
            {row.map((c) => (
              <Button key={c.name} {...c.props} />
            ))}
          </div>
        </div>
      );
    }),
  );
}

export function UiTestPage() {
  return (
    <main className="dev-page">
      <h1 className="dev-title cr-t-title">Component test page</h1>
      <p className="dev-intro">
        Each section shows the design system&apos;s preview next to the React components. They must look the
        same. Check them at desktop width and at phone width, hover each button, and reach each one with the
        Tab key to see the focus ring.
      </p>

      <section className="dev-section">
        <h2 className="dev-heading cr-t-heading">Button</h2>
        <Compare name="Button" previewHtml={buttonPreview}>
          <Rows rows={buttonPreviewRows.map((row) => row.map((props, i) => <Button key={i} {...props} />))} />
        </Compare>
        <h3 className="dev-subheading cr-t-label">Every variant</h3>
        <p className="dev-intro">Not in the preview. Each variant at both sizes, with and without an icon.</p>
        <EveryButton />
      </section>

      <section className="dev-section">
        <h2 className="dev-heading cr-t-heading">Badge</h2>
        <Compare name="Badge" previewHtml={badgePreview}>
          <Rows rows={badgePreviewRows.map((row) => row.map((props, i) => <Badge key={i} {...props} />))} />
        </Compare>
      </section>
    </main>
  );
}
