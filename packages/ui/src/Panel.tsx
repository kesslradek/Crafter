import type { CSSProperties, ReactNode } from 'react';
import { Badge, type BadgeProps } from './Badge.tsx';
import { Button, type ButtonProps } from './Button.tsx';
import { IconSlot } from './Icon.tsx';
import { IconButton } from './IconButton.tsx';
import { Grow, Text } from './Text.tsx';

export type PanelProps = {
  children: ReactNode;
  /** Layout from the screen around it (flex sizing), as a CSS value made of tokens. */
  flex?: string;
};

/** Holds one record or one group of results: the design system's Panel (`cr-panel`), no shadow. */
export function Panel({ children, flex }: PanelProps) {
  const style: CSSProperties | undefined = flex === undefined ? undefined : { flex };
  return (
    <div className="cr-panel" style={style}>
      {children}
    </div>
  );
}

export type PanelHeadProps = {
  /** The record's code, in `code`: "P-027". */
  code: string;
  /** The record's name, in `heading`. */
  name: string;
  /** The close button's own label: "Close details". */
  closeLabel: string;
  onClose: () => void;
  /** Under the name: the record's status as a badge, and a caption that says since when. */
  status?: { badge: BadgeProps; caption?: string };
};

/** The panel's head: the record's code and name on the left, one close button on the right. */
export function PanelHead({ code, name, closeLabel, onClose, status }: PanelHeadProps) {
  return (
    <div className="cr-panel-head">
      <div className="cr-val">
        <Text style="code">{code}</Text>
        <Text style="heading" as="h3">
          {name}
        </Text>
        {status === undefined ? null : (
          <span className="cr-val-row">
            <Badge {...status.badge} />
            {status.caption === undefined ? null : (
              <Text style="caption" muted>
                {status.caption}
              </Text>
            )}
          </span>
        )}
      </div>
      <IconButton icon="close" label={closeLabel} onClick={onClose} />
    </div>
  );
}

export type PanelGroupProps = {
  /** The group's name, in `overline`: "Last seen in the model". */
  title: string;
  /** A caption under the name. */
  caption?: string;
  /** One action at the end of the group's head. */
  action?: ButtonProps;
  children: ReactNode;
};

/** A group inside a panel (`cr-panel-group`), divided from the one before by a `line`. */
export function PanelGroup({ title, caption, action, children }: PanelGroupProps) {
  return (
    <section className="cr-panel-group">
      <div className="cr-group-head">
        <div>
          <Text style="overline" muted as="h4">
            {title}
          </Text>
          {caption === undefined ? null : (
            <Text style="caption" muted as="p">
              {caption}
            </Text>
          )}
        </div>
        {action === undefined ? null : <Button {...action} />}
      </div>
      {children}
    </section>
  );
}

export type PanelFootProps = {
  /** The quiet Cancel. */
  cancel: { label: string; onClick: () => void };
  /** The saving action, last, as the primary button. */
  confirm: Omit<ButtonProps, 'variant'>;
};

/** The foot of a form in a panel (`cr-panel-foot`): Cancel quiet, the saving action last. */
export function PanelFoot({ cancel, confirm }: PanelFootProps) {
  return (
    <div className="cr-panel-foot">
      <Button variant="quiet" label={cancel.label} onClick={cancel.onClick} />
      <Button {...confirm} variant="primary" />
    </div>
  );
}

export type SectionHeadProps = {
  /** The heading, in `heading`: "Solids with no ID". */
  title: string;
  /** The status the group's items share. */
  badge?: BadgeProps;
  /** How many items, in `code`. */
  count?: number;
  /** For a long group that needs nothing from the user: a disclosure button inside the heading. */
  disclosure?: { expanded: boolean; onToggle: () => void };
  /** The group's actions, after a spacer. */
  actions?: readonly ButtonProps[];
};

/** Names a group of results (`cr-section-head`): heading, badge, count, then its actions. */
export function SectionHead({ title, badge, count, disclosure, actions = [] }: SectionHeadProps) {
  return (
    <div className="cr-section-head">
      <Text style="heading" as="h3">
        {disclosure === undefined ? (
          title
        ) : (
          <button
            className="cr-disclose"
            type="button"
            aria-expanded={disclosure.expanded ? 'true' : 'false'}
            onClick={disclosure.onToggle}
          >
            <IconSlot name={disclosure.expanded ? 'chevron-down' : 'chevron-right'} />
            {title}
          </button>
        )}
      </Text>
      {badge === undefined ? null : <Badge {...badge} />}
      {count === undefined ? null : (
        <Text style="code" muted>
          {count}
        </Text>
      )}
      {actions.length === 0 ? null : <Grow />}
      {actions.map((action) => (
        <Button key={action.label} {...action} />
      ))}
    </div>
  );
}

/** A group of results with its head (`cr-section`). */
export function Section({ children }: { children: ReactNode }) {
  return <section className="cr-section">{children}</section>;
}

/** A section's description, `ink-muted`, no wider than `width-measure`. */
export function SectionDescription({ children }: { children: ReactNode }) {
  return <p className="cr-t-body cr-section-desc">{children}</p>;
}
