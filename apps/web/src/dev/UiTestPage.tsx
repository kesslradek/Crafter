// The component test page, at /dev/ui. Each section puts the design system's own preview
// next to the React components that must look the same: the specimens of
// `@crafter/ui/previews`, which packages/ui/src/preview.test.tsx compares by markup and
// e2e/ui.spec.ts by computed style.

import './ui-test-page.css';
import {
  Button,
  Dialog,
  MaterialPicker,
  type ButtonVariant,
  type MaterialOption,
  type WoodName,
} from '@crafter/ui';
import { allPreviews, notPortedReasons, type PreviewRow, type PreviewSpecimen } from '@crafter/ui/previews';
import { buttonVariants, everyButton } from '@crafter/ui/specimens';
import { useState } from 'react';
import { PreviewFrame } from './PreviewFrame.tsx';
import { previewHtml } from './previewHtml.ts';

const specimens: readonly PreviewSpecimen[] = allPreviews;
const groups = [...new Set(specimens.map((s) => s.group))];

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

const anchor = (component: string) => `ui-${component}`;

/** The rows as the preview lays them out: one `cr-stage` per row, or an element outside any stage. */
function Rows({ rows }: { rows: readonly PreviewRow[] }) {
  return rows.map((row, r) =>
    row.kind === 'bare' ? (
      <div key={r} className="dev-bare">
        {row.item}
      </div>
    ) : (
      <div key={r} className={row.top === true ? 'cr-stage cr-stage-top' : 'cr-stage'} style={row.style}>
        {row.items}
      </div>
    ),
  );
}

function Compare({ specimen }: { specimen: PreviewSpecimen }) {
  const html = previewHtml[specimen.component];
  return (
    <div className="dev-compare">
      <div className="dev-column">
        <p className="dev-overline cr-t-overline">Preview</p>
        {html === undefined ? (
          <p className="dev-caption cr-t-caption">No preview is bundled for {specimen.component}.</p>
        ) : (
          <PreviewFrame title={`${specimen.component} preview from the design system`} previewHtml={html} />
        )}
      </div>
      <div className="dev-column">
        <p className="dev-overline cr-t-overline">React</p>
        <div className="dev-specimens" data-specimens={specimen.component}>
          <Rows rows={specimen.rows} />
        </div>
      </div>
    </div>
  );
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

/** A real dialog over the page, to try its focus trap, Escape and the return of focus by hand and in e2e/ui.spec.ts. */
function DialogTrial() {
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState('Nothing yet.');
  return (
    <div className="dev-trial">
      <Button
        variant="secondary"
        label="Open the dialog"
        onClick={() => {
          setOpen(true);
        }}
      />
      <p className="dev-caption cr-t-caption" data-testid="dialog-result">
        {last}
      </p>
      {open ? (
        <Dialog
          id="trial"
          title="Write the trial IDs?"
          closeLabel="Close the trial"
          cancel={{ label: 'Cancel' }}
          confirm={{
            variant: 'primary',
            label: 'Write trial IDs',
            onClick: () => {
              setLast('Confirmed.');
              setOpen(false);
            },
          }}
          onClose={() => {
            setLast('Closed without writing.');
            setOpen(false);
          }}
        >
          Nothing is written: this is the test page.
        </Dialog>
      ) : null}
    </div>
  );
}

const trialWoods: readonly MaterialOption[] = [
  { wood: 'oak', name: 'Oak, European', facts: '680 kg/m³ · 5.0 kN' },
  { wood: 'ash', name: 'Ash, European', facts: '680 kg/m³ · 6.6 kN' },
  { wood: 'walnut', name: 'Walnut, European', facts: '640 kg/m³ · 5.4 kN' },
];

/** A working material picker, to choose a wood by mouse or keyboard, by hand and in e2e/ui.spec.ts. */
function MaterialPickerTrial() {
  const [open, setOpen] = useState(false);
  const [wood, setWood] = useState<WoodName | undefined>(undefined);
  const [search, setSearch] = useState('');
  const shown = trialWoods.filter((w) => w.name.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <div className="dev-trial-picker">
      <MaterialPicker
        label="Material of the trial part"
        value={trialWoods.find((w) => w.wood === wood)}
        ids={{ label: 'trial-mp-label', value: 'trial-mp-value' }}
        open={open}
        onToggle={() => {
          setOpen(!open);
        }}
        onOpenChange={setOpen}
        popover={{
          search: {
            label: 'Find a material',
            placeholder: 'Name, Latin or Czech',
            value: search,
            onChange: setSearch,
          },
          legend: `Woods · ${shown.length}`,
          name: 'trial-mp',
          options: shown,
          value: wood,
          onChange: setWood,
        }}
      />
    </div>
  );
}

export function UiTestPage() {
  return (
    <main className="dev-page">
      <h1 className="dev-title cr-t-title">Component test page</h1>
      <p className="dev-intro">
        Each section shows the design system&apos;s preview next to the React components. They must look the
        same. Check them at desktop width and at phone width, hover each control, and reach each one with the
        Tab key to see the focus ring.
      </p>

      <nav className="dev-index" aria-label="Components on this page">
        {groups.map((group) => (
          <div key={group}>
            <p className="dev-overline cr-t-overline">{group}</p>
            <ul className="dev-index-list">
              {specimens
                .filter((s) => s.group === group)
                .map((s) => (
                  <li key={s.component}>
                    <a className="cr-link cr-t-body" href={`#${anchor(s.component)}`}>
                      {s.component}
                    </a>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </nav>

      {specimens.map((specimen) => (
        <section key={specimen.component} className="dev-section" id={anchor(specimen.component)}>
          <h2 className="dev-heading cr-t-heading">{specimen.component}</h2>
          <Compare specimen={specimen} />
          {specimen.component === 'Button' ? (
            <>
              <h3 className="dev-subheading cr-t-label">Every variant</h3>
              <p className="dev-intro">
                Not in the preview. Each variant at both sizes, with and without an icon.
              </p>
              <EveryButton />
            </>
          ) : null}
          {specimen.component === 'Dialog' ? (
            <>
              <h3 className="dev-subheading cr-t-label">Over the page</h3>
              <p className="dev-intro">
                Not in the preview. Focus starts in the dialog and stays there; Escape closes it; focus then
                returns to the button.
              </p>
              <DialogTrial />
            </>
          ) : null}
          {specimen.component === 'MaterialPicker' ? (
            <>
              <h3 className="dev-subheading cr-t-label">Working</h3>
              <p className="dev-intro">
                Not in the preview. Open it, move between woods with the arrow keys, close it with Escape.
              </p>
              <MaterialPickerTrial />
            </>
          ) : null}
        </section>
      ))}

      <section className="dev-section">
        <h2 className="dev-heading cr-t-heading">Not ported</h2>
        <ul className="dev-index-list">
          {Object.entries(notPortedReasons).map(([name, reason]) => (
            <li key={name} className="cr-t-body">
              {name}: {reason}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
