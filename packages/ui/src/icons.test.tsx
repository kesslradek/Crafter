import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { readIconFiles, readIconOrder, readText, snapshotDir } from '../scripts/generate.ts';
import { iconElements, iconsModule } from '../scripts/icons.ts';
import { canonical, parseMarkup } from '../scripts/markup.ts';
import { loadReference } from '../scripts/reference.ts';
import { iconNames } from './generated/icons.tsx';
import { Icon, IconSlot, type IconSize } from './Icon.tsx';

const reference = loadReference(readText(join(snapshotDir, 'components', 'bundle.js')));
const sizes: readonly IconSize[] = [16, 20, 24];

describe('Icon', () => {
  test('there is one name per SVG file, 49 in all, in the order of order.json', () => {
    expect(iconNames).toEqual(readIconOrder());
    expect([...iconNames].sort()).toEqual(readIconFiles().map((f) => f.name));
    expect(iconNames).toHaveLength(49);
  });

  test('Icon at 16, 20 and 24 is the same markup as Crafter.icon(name, size), for every icon', () => {
    for (const name of iconNames) {
      for (const size of sizes) {
        const react = canonical(parseMarkup(renderToStaticMarkup(<Icon name={name} size={size} />)));
        expect(react, `${name} at ${size}`).toBe(canonical(parseMarkup(reference.icon(name, size))));
      }
    }
  });

  test('each drawing equals its SVG file with the espresso ink replaced by currentColor', () => {
    for (const file of readIconFiles()) {
      const fromFile = canonical(iconElements(file));
      const fromFileRaw = file.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\n?$/, '');
      expect(fromFile).toBe(canonical(parseMarkup(fromFileRaw.replaceAll('#4A3626', 'currentColor'))));
      expect(fromFile).not.toContain('#');
    }
  });

  test('IconSlot is the preview element after Crafter.mount() has filled it', () => {
    const react = renderToStaticMarkup(<IconSlot name="export" />);
    const mounted = `<i class="cr-icon" data-icon="export" aria-hidden="true">${reference.icon('export')}</i>`;
    expect(canonical(parseMarkup(react))).toBe(canonical(parseMarkup(mounted)));
  });

  test('every icon listed in assets/Icons/README.md is a file, and every file is listed', () => {
    const readme = readText(join(snapshotDir, 'assets', 'Icons', 'README.md'));
    const listed = [...readme.matchAll(/^- `([a-z0-9-]+)\.svg`/gm)].map((m) => m[1]).sort();
    expect(listed).toEqual([...iconNames].sort());
  });

  test('generation refuses a file whose root element differs, or that uses a second colour', () => {
    const order = ['a'];
    const good = readIconFiles()[0]?.svg ?? '';
    expect(() =>
      iconsModule([{ name: 'a', svg: good.replace('stroke-width="1.5"', 'stroke-width="2"') }], order),
    ).toThrow(/root element/);
    expect(() =>
      iconsModule([{ name: 'a', svg: good.replace('<path ', '<path fill="#FF0000" ') }], order),
    ).toThrow(/second colour/);
    expect(() => iconsModule([{ name: 'a', svg: good }], ['a', 'b'])).toThrow(/disagree/);
  });

  test('an unknown icon name is a compile-time error', () => {
    // pnpm typecheck fails if this line stops being an error.
    // @ts-expect-error "spoon" is not an icon.
    const element = <Icon name="spoon" size={20} />;
    expect(element).toBeDefined();
  });

  test('a size outside 16, 20 and 24 is a compile-time error', () => {
    // @ts-expect-error 18 is not an icon size.
    const element = <Icon name="add" size={18} />;
    expect(element).toBeDefined();
  });
});
