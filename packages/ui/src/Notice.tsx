import type { ReactNode } from 'react';
import { Badge } from './Badge.tsx';
import { Button, type ButtonProps } from './Button.tsx';
import type { IconName } from './generated/icons.tsx';
import { IconSlot } from './Icon.tsx';
import { Text } from './Text.tsx';

/**
 * The paint of a notice, named by what it is for:
 * - `raised`: plain information before an action
 * - `quiet`: background facts that need no action
 * - `good`: a settled result, after a write
 * - `open`: something to act on outside Crafter
 * - `danger`: a failure, with the solid danger badge in its head
 */
export type NoticeTone = 'raised' | 'quiet' | 'good' | 'open' | 'danger';

/** `warning` is kept for safety and is never a notice's icon (Notice README). */
export type NoticeIcon = Exclude<IconName, 'warning'>;

type NoticeCommon = {
  /** The first line, in `body-strong`: what happened. */
  title: string;
  /** The sentence after it, in `body`: what to do next. */
  children: ReactNode;
  /** One or two actions. */
  actions?: readonly [ButtonProps] | readonly [ButtonProps, ButtonProps];
  /**
   * `status` for a result, `alert` for a failure, `note` for information. Defaults by tone:
   * `note` for raised and quiet, `status` for good and open; a danger notice is always `alert`.
   */
  role?: 'status' | 'note';
};

export type NoticeProps =
  | (NoticeCommon & { tone: 'raised' | 'quiet' | 'good' | 'open'; icon?: NoticeIcon })
  | (NoticeCommon & {
      tone: 'danger';
      /** The danger badge's word: "Import failed". */
      badge: string;
      icon?: undefined;
    });

const toneClass = (tone: NoticeTone): string => {
  switch (tone) {
    case 'raised':
      return 'cr-notice';
    case 'quiet':
      return 'cr-notice cr-notice-quiet';
    case 'good':
      return 'cr-notice cr-notice-good';
    case 'open':
      return 'cr-notice cr-notice-open';
    case 'danger':
      return 'cr-notice cr-notice-danger';
  }
};

const defaultRole = (tone: NoticeTone): 'status' | 'note' | 'alert' => {
  switch (tone) {
    case 'raised':
    case 'quiet':
      return 'note';
    case 'good':
    case 'open':
      return 'status';
    case 'danger':
      return 'alert';
  }
};

/** A message inside the page that says what happened and what to do next: the design system's Notice. */
export function Notice(props: NoticeProps) {
  const title = (
    <Text style="body-strong" as="p">
      {props.title}
    </Text>
  );
  const role = props.tone === 'danger' ? 'alert' : (props.role ?? defaultRole(props.tone));
  return (
    <div className={toneClass(props.tone)} role={role}>
      {props.icon === undefined ? null : <IconSlot name={props.icon} />}
      <div className="cr-notice-body">
        {props.tone === 'danger' ? (
          <div className="cr-notice-head">
            <Badge status="danger" icon="status-fail" label={props.badge} />
            {title}
          </div>
        ) : (
          title
        )}
        <Text style="body" as="p">
          {props.children}
        </Text>
        {props.actions === undefined ? null : (
          <div className="cr-notice-actions">
            {props.actions.map((action) => (
              <Button key={action.label} {...action} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
