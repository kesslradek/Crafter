import type { MouseEvent } from 'react';

export type Tab<Id extends string> = {
  readonly id: Id;
  /** One noun: "Parts". */
  readonly label: string;
  /** A count after the name, in mono. */
  readonly count?: number;
};

export type TabsProps<Id extends string> = {
  /** Names the tab list for screen readers: "Plan". */
  label: string;
  tabs: readonly Tab<Id>[];
  selected: Id;
  onSelect: (id: Id) => void;
};

/**
 * Moves between the parts of one page: the design system's Tabs, buttons with `role="tab"`
 * and `aria-selected`. Arrow keys are not wired; each tab is in the tab order.
 */
export function Tabs<Id extends string>({ label, tabs, selected, onSelect }: TabsProps<Id>) {
  return (
    <div className="cr-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          className="cr-tab"
          role="tab"
          type="button"
          aria-selected={tab.id === selected ? 'true' : 'false'}
          onClick={() => {
            onSelect(tab.id);
          }}
        >
          {tab.label}
          {tab.count === undefined ? null : (
            <>
              {' '}
              <span className="cr-count">{tab.count}</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}

export type LinkTab = {
  readonly label: string;
  readonly href: string;
  /** The page shown now: `aria-current="page"`, painted like a selected tab. */
  readonly current?: boolean;
  /** A count after the name: what is left to do there. */
  readonly count?: number;
  /** What the count means, for screen readers: "3 to settle". */
  readonly countLabel?: string;
};

export type LinkTabsProps = {
  tabs: readonly LinkTab[];
  /**
   * Called instead of following the link, for a client-side route. Without it the
   * browser follows `href`.
   */
  onNavigate?: (href: string) => void;
};

/** Tabs written as links, for destinations that are each their own page (Shell, "destinations"). */
export function LinkTabs({ tabs, onNavigate }: LinkTabsProps) {
  const follow = (href: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (onNavigate === undefined || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    onNavigate(href);
  };
  return (
    <div className="cr-tabs">
      {tabs.map((tab) => (
        <a
          key={tab.label}
          className="cr-tab"
          href={tab.href}
          aria-current={tab.current === true ? 'page' : undefined}
          onClick={follow(tab.href)}
        >
          {tab.label}
          {tab.count === undefined ? null : (
            <>
              {' '}
              <span className="cr-count" aria-label={tab.countLabel}>
                {tab.count}
              </span>
            </>
          )}
        </a>
      ))}
    </div>
  );
}
