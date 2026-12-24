// History navigation without a router library. Every link is a real `<a href>`: a click on one
// that stays in this app is turned into `history.pushState`, so the page does not reload, and the
// back button, a reload and opening a link in a new tab all work as for any page.
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

/** What a page may hand to the next one through the history entry: a notice to show once there. */
export const flashSchema = z.object({
  flash: z.object({
    tone: z.enum(['good', 'danger']),
    /** The danger notice's badge word: "Import failed". */
    badge: z.string().optional(),
    title: z.string(),
    message: z.string(),
  }),
});
export type Flash = z.infer<typeof flashSchema>['flash'];

export interface AppLocation {
  readonly pathname: string;
  /** The query string, `?part=P-002` or empty. */
  readonly search: string;
  readonly flash: Flash | null;
}

const listeners = new Set<() => void>();

function read(): AppLocation {
  const state = flashSchema.safeParse(window.history.state);
  return {
    pathname: window.location.pathname,
    search: window.location.search,
    flash: state.success ? state.data.flash : null,
  };
}

let current: AppLocation | null = null;

function snapshot(): AppLocation {
  current ??= read();
  return current;
}

function changed() {
  current = read();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener('popstate', changed);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('popstate', changed);
  };
}

/** Goes to another page of the app, as a link would; `flash` is shown once by the page it opens. */
export function navigate(href: string, flash?: Flash): void {
  window.history.pushState(flash === undefined ? null : { flash }, '', href);
  window.scrollTo(0, 0);
  changed();
}

/**
 * Sets or removes one parameter of the address in place, keeping the history entry and its
 * notice: a selection is not a page, so it adds nothing to the back button.
 */
export function replaceParam(name: string, value: string | null): void {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  if (url.href === window.location.href) return;
  window.history.replaceState(window.history.state, '', url);
  changed();
}

/** One parameter of the address now, or null. */
export const paramOf = (location: AppLocation, name: string): string | null =>
  new URLSearchParams(location.search).get(name);

/** The page shown now, updated on every navigation and on the back and forward buttons. */
export function useAppLocation(serverPathname?: string): AppLocation {
  return useSyncExternalStore(subscribe, snapshot, () => ({
    pathname: serverPathname ?? '/',
    search: '',
    flash: null,
  }));
}

/**
 * Follows same-origin links in the page with `navigate`. A click with a modifier key, on a link
 * with a target or a download, or to another origin is left to the browser.
 */
export function followLinksInApp(root: Document): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(target instanceof HTMLAnchorElement)) return;
    if (target.target !== '' || target.hasAttribute('download')) return;
    const url = new URL(target.href);
    if (url.origin !== window.location.origin) return;
    if (url.pathname === window.location.pathname && url.hash !== '') return;
    event.preventDefault();
    navigate(url.pathname + url.search);
  };
  root.addEventListener('click', onClick);
  return () => {
    root.removeEventListener('click', onClick);
  };
}
