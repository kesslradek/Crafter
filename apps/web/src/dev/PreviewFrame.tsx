// Shows one of the design system's preview.html files as the master intends it: in its
// own document, with the snapshot's tokens.css, bundle.css and bundle.js loaded, and
// Crafter.mount() run by the preview itself. Everything is bundled at build time; the
// client reads no file at run time.

import tokensCss from '@crafter/ui/design-system/tokens.css?inline';
import bundleCss from '@crafter/ui/design-system/components/bundle.css?inline';
import bundleJs from '@crafter/ui/design-system/components/bundle.js?raw';
import { useCallback, useEffect, useRef, useState } from 'react';

/** The preview with the files it expects injected before `</head>`. */
export function previewDocument(previewHtml: string): string {
  if (!previewHtml.includes('</head>')) throw new Error('The preview has no </head>');
  return previewHtml.replace(
    '</head>',
    () => `<style>${tokensCss}\n${bundleCss}</style>\n<script>${bundleJs}</script>\n</head>`,
  );
}

export function PreviewFrame({ title, previewHtml }: { title: string; previewHtml: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  // The measured height of the preview's content, so the frame never scrolls.
  const [heightPx, setHeightPx] = useState<number | undefined>(undefined);
  const [observer, setObserver] = useState<ResizeObserver | undefined>(undefined);

  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (doc == null) return;
    setHeightPx(doc.documentElement.scrollHeight);
    const next = new ResizeObserver(() => {
      setHeightPx(doc.documentElement.scrollHeight);
    });
    next.observe(doc.body);
    setObserver(next);
  }, []);

  // Disconnects the previous observer when the frame reloads, and the last one on unmount.
  useEffect(() => () => observer?.disconnect(), [observer]);

  return (
    <iframe
      ref={frame}
      className="dev-frame"
      title={title}
      srcDoc={previewDocument(previewHtml)}
      onLoad={measure}
      style={heightPx === undefined ? undefined : { height: heightPx }}
    />
  );
}
