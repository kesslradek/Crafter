import { Notice, type ButtonProps } from '@crafter/ui';
import { useEffect, useRef, type ReactNode } from 'react';
import type { NoticeContent } from './wording.ts';

export type NoticeActions = {
  /** Runs `importModel`; the page shows the result. */
  readonly onImportAgain: () => void;
  /** Reads the screen's data again. */
  readonly onReadAgain: () => void;
};

/** A notice from `wording.ts`, with its one action wired to the page's callbacks. */
export function FeedbackNotice({
  content,
  actions,
  extra = [],
}: {
  content: NoticeContent;
  actions: NoticeActions;
  /** More actions after the notice's own, such as "Dismiss". */
  extra?: readonly ButtonProps[];
}) {
  const own: ButtonProps[] = [];
  switch (content.action) {
    case undefined:
      break;
    case 'import-again':
      own.push({ variant: 'secondary', label: 'Import again', onClick: actions.onImportAgain });
      break;
    case 'read-again':
      own.push({ variant: 'secondary', label: 'Read again', onClick: actions.onReadAgain });
      break;
  }
  const all = [...own, ...extra];
  const first = all[0];
  const second = all[1];
  const buttons: readonly [ButtonProps] | readonly [ButtonProps, ButtonProps] | undefined =
    first === undefined ? undefined : second === undefined ? [first] : [first, second];
  if (content.tone === 'danger') {
    return (
      <Notice
        tone="danger"
        badge={content.badge ?? 'Failed'}
        title={content.title}
        {...(buttons === undefined ? {} : { actions: buttons })}
      >
        {content.body}
      </Notice>
    );
  }
  return (
    <Notice
      tone={content.tone}
      title={content.title}
      {...(buttons === undefined ? {} : { actions: buttons })}
    >
      {content.body}
    </Notice>
  );
}

/**
 * Holds a notice that appears after an action, and takes focus when it appears, so focus is
 * never left on a control the action removed (a section that emptied, a closed dialog).
 */
export function FocusedRegion({ focusKey, children }: { focusKey: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, [focusKey]);
  return (
    <div ref={box} tabIndex={-1} className="rc-focus-region">
      {children}
    </div>
  );
}
