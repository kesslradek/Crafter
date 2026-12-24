import { Badge, type BadgeProps } from './Badge.tsx';
import { Button, type ButtonProps } from './Button.tsx';
import { IconSlot } from './Icon.tsx';
import { LinkTabs, type LinkTab } from './Tabs.tsx';
import { Text } from './Text.tsx';

export type Crumb = { readonly label: string; readonly href: string };

export type AppBarProps = {
  /** Where the name "Crafter" goes. */
  homeHref: string;
  /** The pages above this one, as links. */
  crumbs: readonly Crumb[];
  /** The current page, last in the breadcrumb: "HX-001 Hex pendant". */
  current: string;
};

/** The app bar (`cr-appbar`): the name "Crafter" and a breadcrumb ending in the current page. */
export function AppBar({ homeHref, crumbs, current }: AppBarProps) {
  return (
    <div className="cr-appbar">
      <a className="cr-brand" href={homeHref}>
        Crafter
      </a>
      <nav aria-label="Breadcrumb">
        <ol className="cr-crumbs">
          {crumbs.map((crumb, i) => (
            <li key={crumb.label}>
              {i === 0 ? null : <IconSlot name="chevron-right" />}
              <a href={crumb.href}>{crumb.label}</a>
            </li>
          ))}
          <li>
            {crumbs.length === 0 ? null : <IconSlot name="chevron-right" />}
            <span aria-current="page">{current}</span>
          </li>
        </ol>
      </nav>
    </div>
  );
}

export type DesignBarProps = {
  /** The design's name, in `display`: "Hex pendant". */
  name: string;
  /** The design's code and revision, in `code`: "HX-001", "R01". */
  code: string;
  revision: string;
  /** The revision's state: Draft, Released. */
  revisionBadge: BadgeProps;
  /**
   * The model's state at the right: its badge, the time of the last import, and the action.
   * A design with no model, or one not imported yet, has no time and no action here: its
   * model view offers them.
   */
  model: { badge: BadgeProps; time?: string; action?: Omit<ButtonProps, 'variant'> };
  /** After the revision's badge, quiet: "Edit design details…" (D21). */
  details?: Omit<ButtonProps, 'variant'>;
};

/** The design bar (`cr-designbar`): the design, its revision and the model's state, on every screen of a design. */
export function DesignBar({ name, code, revision, revisionBadge, model, details }: DesignBarProps) {
  return (
    <div className="cr-designbar">
      <div className="cr-designid">
        <Text style="display" as="p">
          {name}
        </Text>
        <Text style="code" muted>
          {code} · {revision}
        </Text>
        <Badge {...revisionBadge} />
        {details === undefined ? null : <Button {...details} variant="quiet" />}
      </div>
      <div className="cr-modelstate" aria-label="Model">
        <Badge {...model.badge} />
        {model.time === undefined ? null : (
          <Text style="caption" muted>
            {model.time}
          </Text>
        )}
        {model.action === undefined ? null : <Button {...model.action} variant="secondary" />}
      </div>
    </div>
  );
}

export type DestinationsProps = {
  /** Names the navigation: the design's name. */
  label: string;
  /** Model, Reconcile, Cut list; the current one marked. */
  tabs: readonly LinkTab[];
  onNavigate?: (href: string) => void;
};

/** The design's destinations (`cr-destinations`): Tabs written as links, each its own page. */
export function Destinations({ label, tabs, onNavigate }: DestinationsProps) {
  return (
    <nav className="cr-destinations" aria-label={label}>
      <LinkTabs tabs={tabs} {...(onNavigate === undefined ? {} : { onNavigate })} />
    </nav>
  );
}

export type ShellProps = {
  appBar: AppBarProps;
  /** Every screen of a design has it; the list of designs does not. */
  designBar?: DesignBarProps;
  destinations?: DestinationsProps;
};

/** The frame round every screen: the app bar, and for a design its design bar and destinations, in a `<header>`. */
export function Shell({ appBar, designBar, destinations }: ShellProps) {
  return (
    <header>
      <AppBar {...appBar} />
      {designBar === undefined ? null : <DesignBar {...designBar} />}
      {destinations === undefined ? null : <Destinations {...destinations} />}
    </header>
  );
}
