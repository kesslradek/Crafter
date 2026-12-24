import { badgePreviewRows, buttonPreviewRows, everyButton } from '@crafter/ui/specimens';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { App } from './App.tsx';
import { previewDocument } from './dev/PreviewFrame.tsx';
import { pageFor } from './pages.ts';

describe('pages', () => {
  test('the path picks the page', () => {
    expect(pageFor('/')).toBe('home');
    expect(pageFor('/dev/ui')).toBe('dev-ui');
    expect(pageFor('/dev/ui/')).toBe('dev-ui');
    expect(pageFor('/dev/uix')).toBe('not-found');
    expect(pageFor('/dev/viewer')).toBe('dev-viewer');
    expect(pageFor('/dev/viewer/')).toBe('dev-viewer');
  });

  test('an unknown path names itself and offers the test page', () => {
    const html = renderToStaticMarkup(<App pathname="/nowhere" />);
    expect(html).toContain('There is no page at /nowhere.');
    expect(html).toContain('href="/dev/ui"');
    expect(html).toContain('href="/dev/viewer"');
  });
});

describe('the component test page', () => {
  const html = renderToStaticMarkup(<App pathname="/dev/ui" />);
  const count = (needle: string) => html.split(needle).length - 1;

  test('shows every Button from the preview and every combination', () => {
    const fromPreview = buttonPreviewRows.flat().length;
    expect(count('<button class="cr-btn ')).toBe(fromPreview + everyButton().length);
  });

  test('shows every Badge from the preview', () => {
    expect(count('<span class="cr-badge')).toBe(badgePreviewRows.flat().length);
  });

  test('embeds both previews with the reference script that fills their icons', () => {
    expect(count('<iframe')).toBe(2);
    const doc = previewDocument('<html><head><title>x</title></head><body></body></html>');
    expect(doc).toMatch(/<script>[\s\S]*window\.Crafter[\s\S]*<\/script>\n<\/head>/);
  });
});
