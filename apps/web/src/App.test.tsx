import { allPreviews } from '@crafter/ui/previews';
import { badgePreviewRows, buttonPreviewRows, everyButton } from '@crafter/ui/specimens';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { App } from './App.tsx';
import { previewDocument } from './dev/PreviewFrame.tsx';
import { pageFor, routeFor } from './pages.ts';

describe('pages', () => {
  test('the path picks the page', () => {
    expect(pageFor('/')).toBe('designs');
    expect(pageFor('/designs')).toBe('designs');
    expect(pageFor('/designs/')).toBe('designs');
    expect(pageFor('/designs/new')).toBe('new-design');
    expect(routeFor('/designs/HX-001')).toEqual({ page: 'model', code: 'HX-001' });
    expect(routeFor('/designs/HX-001/reconcile')).toEqual({ page: 'reconcile', code: 'HX-001' });
    expect(routeFor('/designs/HX-001/cut-list')).toEqual({ page: 'cut-list', code: 'HX-001' });
    expect(routeFor('/designs/HX-001/cut-list/print/')).toEqual({ page: 'cut-list-print', code: 'HX-001' });
    // Not a design code, or a page a design does not have.
    expect(pageFor('/designs/hx-001')).toBe('not-found');
    expect(pageFor('/designs/HX-000')).toBe('not-found');
    expect(pageFor('/designs/HX-001/steps')).toBe('not-found');
    expect(pageFor('/designs/%E0%A4%A')).toBe('not-found');
    expect(pageFor('/dev/ui')).toBe('dev-ui');
    expect(pageFor('/dev/ui/')).toBe('dev-ui');
    expect(pageFor('/dev/uix')).toBe('not-found');
    expect(pageFor('/dev/viewer')).toBe('dev-viewer');
    expect(pageFor('/dev/viewer/')).toBe('dev-viewer');
    // The reconcile branch's development routes are gone with its stand-in shell.
    expect(pageFor('/dev/reconcile/HX-001')).toBe('not-found');
    expect(pageFor('/dev/cut-list/HX-001/print')).toBe('not-found');
  });

  test('an unknown path names itself and offers the test page', () => {
    const html = renderToStaticMarkup(<App pathname="/nowhere" />);
    expect(html).toContain('There is no page at /nowhere.');
    expect(html).toContain('href="/designs"');
    expect(html).toContain('href="/dev/ui"');
    expect(html).toContain('href="/dev/viewer"');
  });
});

describe('the component test page', () => {
  const html = renderToStaticMarkup(<App pathname="/dev/ui" />);
  /** The markup of one component's section. */
  const section = (component: string) => {
    const start = html.indexOf(`id="ui-${component}"`);
    if (start === -1) throw new Error(`No section for ${component}`);
    const end = html.indexOf('<section', start);
    return html.slice(start, end === -1 ? undefined : end);
  };
  const count = (text: string, needle: string) => text.split(needle).length - 1;

  test('has a section, an index entry and a preview frame for every ported component', () => {
    for (const { component } of allPreviews) {
      expect(html, component).toContain(`href="#ui-${component}"`);
      expect(section(component), component).toContain(`data-specimens="${component}"`);
      expect(count(section(component), '<iframe'), component).toBe(1);
    }
    expect(count(html, '<iframe')).toBe(allPreviews.length);
  });

  test('shows every Button from the preview and every combination', () => {
    const fromPreview = buttonPreviewRows.flat().length;
    expect(count(section('Button'), '<button class="cr-btn ')).toBe(fromPreview + everyButton().length);
  });

  test('shows every Badge from the preview', () => {
    expect(count(section('Badge'), '<span class="cr-badge')).toBe(badgePreviewRows.flat().length);
  });

  test('embeds the previews with the reference script that fills their icons', () => {
    const doc = previewDocument('<html><head><title>x</title></head><body></body></html>');
    expect(doc).toMatch(/<script>[\s\S]*window\.Crafter[\s\S]*<\/script>\n<\/head>/);
  });
});
