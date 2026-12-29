import { tick } from 'svelte';

export type ShelfTab = 'to-read' | 'read' | 'passed';
export const SHELF_TABS: ShelfTab[] = ['to-read', 'read', 'passed'];

export type Route =
  | { name: 'home' }
  | { name: 'scout' }
  | { name: 'shelf'; tab: ShelfTab }
  | { name: 'scan' }
  | { name: 'settings' }
  | { name: 'rate' }
  | { name: 'shared' }
  | { name: 'book'; slug: string }
  | { name: 'read'; slug: string }
  | { name: 'listen'; slug: string };

/** A section of the bottom bar. A book, its reader and its audiobook belong to the section they were opened from; the rating run to Shelves. */
export type Section = Exclude<Route['name'], BookRoute['name'] | 'rate' | 'shared'>;
type BookRoute = Extract<Route, { slug: string }>;

/** Whether the route is about one book: its page, the book itself, or its audiobook. */
export function isBook(route: Route): route is BookRoute {
  return 'slug' in route;
}

/** The bar's section for a page that isn't a book page. */
export function sectionOf(route: Exclude<Route, BookRoute>): Section {
  if (route.name === 'shared') return 'home';
  return route.name === 'rate' ? 'shelf' : route.name;
}

export function parseRoute(hash: string): Route {
  const [name, arg] = hash.replace(/^#\/?/, '').split('/');
  switch (name) {
    case 'scout':
    case 'scan':
    case 'settings':
    case 'rate':
    case 'shared':
      return { name };
    case 'shelf':
      return { name: 'shelf', tab: SHELF_TABS.includes(arg as ShelfTab) ? (arg as ShelfTab) : 'to-read' };
    case 'book':
    case 'read':
    case 'listen':
      return arg ? { name, slug: decodeURIComponent(arg) } : { name: 'home' };
    default:
      return { name: 'home' };
  }
}

export function href(route: Route): string {
  switch (route.name) {
    case 'shelf':
      return `#/shelf/${route.tab}`;
    case 'book':
    case 'read':
    case 'listen':
      return `#/${route.name}/${encodeURIComponent(route.slug)}`;
    case 'home':
      return '#/';
    default:
      return `#/${route.name}`;
  }
}

/** This app's mark on a history entry: its place in the app's own history. */
const KEY = 'libraryStep';

function stepOf(state: unknown): number | undefined {
  const step = (state as Record<string, unknown> | null)?.[KEY];
  return typeof step === 'number' ? step : undefined;
}

class Router {
  route = $state<Route>(typeof location === 'undefined' ? { name: 'home' } : parseRoute(location.hash));
  /** The last section shown, so a book page keeps the bar on the section it came from. */
  from = $state<Section | null>(null);
  /** Whether the page before this one is in the app, so Back can return to it without leaving. */
  canGoBack = $state(false);
  /** Bumped on each page change after the first, for moving focus to the new page. */
  changes = $state(0);

  private step = 0;
  private readonly scrolls = new Map<number, number>();

  constructor() {
    if (typeof window === 'undefined') return;
    if (!isBook(this.route)) this.from = sectionOf(this.route);
    // Scroll is put back by hand, after the page for that entry has been drawn.
    history.scrollRestoration = 'manual';
    this.step = stepOf(history.state) ?? 0;
    this.mark(this.step);
    this.canGoBack = this.step > 0;

    window.addEventListener('hashchange', () => {
      this.scrolls.set(this.step, window.scrollY);
      const known = stepOf(history.state);
      // An entry without our mark is new (a link was followed); a marked one was returned to.
      this.step = known ?? this.step + 1;
      if (known === undefined) this.mark(this.step);
      this.canGoBack = this.step > 0;
      this.route = parseRoute(location.hash);
      if (!isBook(this.route)) this.from = sectionOf(this.route);
      this.changes++;
      const y = known === undefined ? 0 : (this.scrolls.get(this.step) ?? 0);
      void tick().then(() => window.scrollTo(0, y));
    });
  }

  private mark(step: number) {
    history.replaceState({ ...(history.state ?? {}), [KEY]: step }, '');
  }

  go(route: Route) {
    location.hash = href(route);
  }

  /** Goes to a page in place of this one, so that Back doesn't return here. */
  replace(route: Route) {
    history.replaceState(history.state, '', href(route));
    this.route = route;
    this.changes++;
  }

  /** Back to the page before, when it's in the app; otherwise to the given page. */
  back(fallback: Route) {
    if (this.canGoBack) history.back();
    else this.go(fallback);
  }
}

export const router = new Router();
