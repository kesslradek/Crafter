import type { ReactNode } from 'react';
import { Button } from './Button.tsx';
import type { IconName } from './generated/icons.tsx';
import { IconSlot } from './Icon.tsx';
import { Link } from './Link.tsx';
import { Text } from './Text.tsx';

export type EmptyStateProps = {
  /** At 24. */
  icon: IconName;
  /** Names what is missing: "No model attached". */
  title: string;
  /** One or two sentences: what is missing and what it is for. */
  body: string;
  /** The one action that fixes it, as the view's primary button. */
  action: { label: string; icon?: IconName; onClick: () => void };
  /** A second, quiet action after the primary one: "Replace file…". */
  secondary?: { label: string; onClick: () => void };
  /** A link to help after the button. */
  help?: { label: string; href: string };
  /** More of the body before the actions: a second paragraph, or the facts the action depends on. */
  children?: ReactNode;
  /** The heading's level in the page. */
  level?: 'h2' | 'h3';
};

/** Fills a view that has nothing to show yet, and says how to fill it (`cr-empty`). */
export function EmptyState({
  icon,
  title,
  body,
  action,
  secondary,
  help,
  children,
  level = 'h3',
}: EmptyStateProps) {
  return (
    <div className="cr-empty">
      <IconSlot name={icon} size="lg" />
      <Text style="title" as={level}>
        {title}
      </Text>
      <Text style="body" as="p">
        {body}
      </Text>
      {children}
      <div className="cr-empty-actions">
        <Button variant="primary" {...action} />
        {secondary === undefined ? null : (
          <Button variant="quiet" label={secondary.label} onClick={secondary.onClick} />
        )}
        {help === undefined ? null : <Link label={help.label} href={help.href} size="body" />}
      </div>
    </div>
  );
}
