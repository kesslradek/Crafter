// Marks, grain swatches and wood pictograms: the generated modules are up to date, and each
// React drawing is the same markup as the snapshot's own bundle.js draws.

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import {
  manifestOrder,
  readGrainFiles,
  readText,
  readWoodFiles,
  snapshotDir,
  snapshotReference,
} from '../scripts/generate.ts';
import { grainElements, iconElements } from '../scripts/icons.ts';
import { canonical, parseMarkup } from '../scripts/markup.ts';
import { join } from 'node:path';
import { markNames } from './generated/marks.tsx';
import { woodNames } from './generated/woods.tsx';
import { WoodSlot } from './Icon.tsx';
import { GrainSwatch, Mark } from './Mark.tsx';
import { readViewerColours } from './Viewer.tsx';

const reference = snapshotReference();
const same = (react: string, ref: string) => {
  expect(canonical(parseMarkup(react))).toBe(canonical(parseMarkup(ref)));
};

describe('marks', () => {
  test("the marks are bundle.js's, in its order", () => {
    expect([...markNames]).toEqual(Object.keys(reference.marks));
  });

  test('each Mark, with and without a label, is the same markup as Crafter.mark(name, label)', () => {
    for (const name of markNames) {
      same(renderToStaticMarkup(<Mark name={name} />), reference.mark(name));
      same(
        renderToStaticMarkup(<Mark name={name} label={'Box & "tick" <1>'} />),
        reference.mark(name, 'Box & "tick" <1>'),
      );
    }
  });

  test('an unknown mark is a type error', () => {
    // @ts-expect-error "star" is not a mark.
    const element = <Mark name="star" />;
    expect(element).toBeDefined();
  });
});

describe('grain swatches', () => {
  test('there is one per wood, in the manifest order, and each drawing is its file', () => {
    expect(manifestOrder('Grain')).toEqual([...woodNames]);
    expect(
      readGrainFiles()
        .map((f) => f.name)
        .sort(),
    ).toEqual([...woodNames].sort());
    for (const file of readGrainFiles()) {
      expect(canonical(grainElements(file)), file.name).toBe(
        canonical(parseMarkup(reference.grains[file.name] ?? '')),
      );
    }
  });

  test('each GrainSwatch at 48 and at 64 is the same markup as Crafter.grain(name, width)', () => {
    for (const wood of woodNames) {
      same(renderToStaticMarkup(<GrainSwatch wood={wood} />), reference.grain(wood, 48));
      same(renderToStaticMarkup(<GrainSwatch wood={wood} width={64} />), reference.grain(wood, 64));
    }
  });
});

describe('wood pictograms', () => {
  test('there is one per species, in the manifest order', () => {
    expect([...woodNames]).toEqual(manifestOrder('Wood'));
    expect(
      readWoodFiles()
        .map((f) => f.name)
        .sort(),
    ).toEqual([...woodNames].sort());
  });

  test("each WoodSlot is the preview's [data-icon=wood-…] element filled by Crafter.icon, and its drawing is its file", () => {
    for (const wood of woodNames) {
      same(
        renderToStaticMarkup(<WoodSlot wood={wood} />),
        `<i class="cr-icon" data-icon="wood-${wood}" aria-hidden="true">${reference.icon(`wood-${wood}`)}</i>`,
      );
    }
    for (const file of readWoodFiles()) {
      expect(canonical(iconElements(file)), file.name).toBe(
        canonical(parseMarkup(reference.icons[`wood-${file.name}`] ?? '')),
      );
    }
  });
});

describe('viewer paints', () => {
  /** A property reader over the snapshot's tokens.css, resolving var() as a browser's computed value does. */
  function tokensReader(): (property: string) => string {
    const css = readText(join(snapshotDir, 'tokens.css'));
    const values = new Map(
      [...css.matchAll(/^\s*(--[a-z0-9-]+): ([^;]+);$/gm)].map((m) => [m[1] ?? '', m[2] ?? '']),
    );
    const resolve = (value: string): string =>
      value.replace(/var\((--[a-z0-9-]+)\)/g, (_, name: string) => resolve(values.get(name) ?? ''));
    return (property) => resolve(values.get(property) ?? '');
  }

  test('every paint the 3D viewer reads is a token of the snapshot', () => {
    const colours = readViewerColours(tokensReader());
    expect(colours.face.selected).toBe(tokensReader()('--copper'));
    expect(colours.edge.rest).toBe(tokensReader()('--espresso'));
    expect(colours.width).toEqual({ seam: 0.5, edge: 1, line: 1.25, selected: 2.5 });
  });

  test('a width as a production build writes it is read the same: ".5px" is 0.5', () => {
    // Vite's CSS minifier drops the leading zero; the built app's viewer refused to draw before this.
    const read = tokensReader();
    const minified = (property: string) => read(property).replace(/^0\./, '.');
    expect(minified('--viewer-seam')).toBe('.5px');
    expect(readViewerColours(minified).width).toEqual({ seam: 0.5, edge: 1, line: 1.25, selected: 2.5 });
    expect(() => readViewerColours((p) => (p === '--viewer-seam' ? '.px' : read(p)))).toThrow(/not a size/);
  });

  test('a missing token is refused, not guessed', () => {
    expect(() => readViewerColours(() => '')).toThrow(/not defined/);
  });
});
