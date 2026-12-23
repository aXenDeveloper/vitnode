import type { AnyRouter, ParsedLocation } from "@tanstack/react-router";

import type {
  PageTransition,
  PageTransitionHint,
  PageTransitionKind,
} from "./resolve";

import { resolvePageTransition } from "./resolve";

export const PAGE_VIEW_TRANSITION_TYPE = "vitnode-page";

const REGION_NAME = "vitnode-page-region";
const REGION_TYPE = "vitnode-region";
/**
 * Past this, a slide no longer reads as an answer to the click: fade instead,
 * unless the opened item travels and ties the new page to the click.
 */
const READY_BUDGET_MS = 100;
/** How long the page may stand still while the new one renders. */
const FREEZE_BUDGET_MS = 250;
/** How long after a click a navigation still counts as started by it. */
const CLICK_WINDOW_MS = 500;
/** Wider than this, a snapshot would stretch: the parts don't match in shape. */
const MAX_SHAPE_RATIO = 1.75;
const FALLBACK_MS = 200;
const FALLBACK_DISTANCE_PX = 40;

/** Drawn over the page, so they need a layer of their own while it moves. */
const CHROME_SELECTOR =
  '[data-page-chrome],[data-sonner-toaster],[data-slot="navigation-progress"]';
/**
 * Links here lead to unrelated sections: the page fades in place. A `<header>`
 * inside the page belongs to its content.
 */
const NAVIGATION_SELECTOR =
  ':is(header,footer):not([data-page-region] *),[data-slot="sidebar"],[role="menu"],[data-page-chrome],[data-base-ui-portal] [role="dialog"]';

export interface LocationChange {
  fromLocation?: ParsedLocation;
  pathChanged: boolean;
  toLocation: ParsedLocation;
}

/** From one page to another; the first load has no page to leave. */
type PageChange = LocationChange & { fromLocation: ParsedLocation };

interface PageRegionMatch {
  element: HTMLElement;
  id: string;
}

interface NavigationOrigin {
  at: number;
  element: Element;
  hint?: PageTransitionHint;
  tabs?: { from: number; to: number };
}

/** Which page lists the item whose parts travel. */
type ItemSide = "new" | "old";

interface EntryRecord extends PageTransition {
  /** Which of several copies of each part was used, for the way back. */
  itemIndexes: ReadonlyMap<string, number>;
  itemSide?: ItemSide;
}

interface PendingTransition {
  item?: { path: string; side: ItemSide };
  itemIndexes: Map<string, number>;
  oldTop: number;
  parts: Map<string, DOMRect>;
  regionId: string;
}

interface RenderedNavigation {
  origin?: NavigationOrigin;
  pending?: PendingTransition;
}

const HINTS: readonly string[] = ["back", "fade", "forward", "none"];

const isHint = (
  value: null | string | undefined,
): value is PageTransitionHint => !!value && HINTS.includes(value);

const isPageChange = (change: LocationChange): change is PageChange =>
  change.pathChanged && change.fromLocation !== undefined;

/** Negative for Back, `0` for a replaced entry. */
const historyDeltaOf = ({ fromLocation, toLocation }: PageChange): number =>
  toLocation.state.__TSR_index - fromLocation.state.__TSR_index;

const entryKey = (location: ParsedLocation): string =>
  location.state.__TSR_key ?? location.href;

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isOnScreen = (element: Element): boolean => {
  const { bottom, height, top, width } = element.getBoundingClientRect();

  return width > 0 && height > 0 && bottom > 0 && top < window.innerHeight;
};

/** Text that wraps differently on the two pages would show twice on the way. */
const isOneLine = (element: Element): boolean => {
  const range = document.createRange();
  range.selectNodeContents(element);
  const rects = [...range.getClientRects()].filter(({ width }) => width > 0);
  const tops = rects.map(({ top }) => top);
  const height = Math.max(...rects.map(rect => rect.height));

  // Lines can overlap with a tight line height, but never by half.
  return Math.max(...tops) - Math.min(...tops) < height / 2;
};

const isShown = (element: Element | null): element is HTMLElement =>
  element instanceof HTMLElement &&
  element !== document.body &&
  element.getClientRects().length > 0;

/** An open dialog or menu lies over the page: fading everything keeps it whole. */
const hasOpenOverlay = (): boolean =>
  [
    ...document.querySelectorAll(
      '[data-base-ui-portal] :is([role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"])',
    ),
  ].some(isShown);

const regionById = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-page-region="${CSS.escape(id)}"]`);

const matchedRegion = (
  router: AnyRouter,
  { fromLocation, toLocation }: PageChange,
): null | PageRegionMatch => {
  const [toRoutes] = router.getMatchedRoutes(toLocation.pathname);
  const toIds = new Set(toRoutes.map(route => route.id));
  const [fromRoutes] = router.getMatchedRoutes(fromLocation.pathname);

  for (const route of [...fromRoutes].reverse()) {
    const id: string = route.id;
    if (!toIds.has(id)) continue;
    const element = regionById(id);
    if (element) return { element, id };
  }

  return null;
};

/**
 * What surrounds the parts of the clicked copy, when the item is on the page
 * more than once: as far up from the click as no part shows up twice.
 */
const clickedCopy = (
  items: readonly HTMLElement[],
  clicked: Element | undefined,
): Element | undefined => {
  let scope: Element | undefined;
  for (
    let element = clicked;
    element;
    element = element.parentElement ?? undefined
  ) {
    const parts = items
      .filter(item => element?.contains(item))
      .map(item => item.dataset.sharedPart);
    if (scope && new Set(parts).size < parts.length) break;
    if (parts.length > 0) scope = element;
  }

  return scope;
};

/**
 * The link of the list item at `path`, around one of its parts or inside it.
 * The one on screen when the item is on the page more than once.
 */
const openedLink = (
  region: HTMLElement,
  path: string,
): HTMLElement | undefined => {
  const escaped = CSS.escape(path);
  const links = [
    ...region.querySelectorAll<HTMLElement>(`[data-shared-item="${escaped}"]`),
    // Rows opened with a button beside the name, and items without parts.
    ...region.querySelectorAll<HTMLElement>(`a[href$="${escaped}"]`),
  ]
    .map(
      part =>
        part.closest<HTMLElement>("a[href]") ??
        // Not another link in it, such as a topic author's profile.
        part.querySelector<HTMLElement>(`a[href$="${escaped}"]`),
    )
    .filter(link => link !== null)
    .filter(link => isShown(link) && !link.closest('[aria-hidden="true"]'));

  return links.find(isOnScreen) ?? links[0];
};

const originOf = (event: MouseEvent): NavigationOrigin | undefined => {
  if (!(event.target instanceof Element)) return undefined;
  const element = event.target;
  const tab = element.closest('a[role="tab"]');
  const list = tab?.closest('[role="tablist"]');
  const hinted = element
    .closest("[data-page-transition]")
    ?.getAttribute("data-page-transition");
  const origin: NavigationOrigin = { at: performance.now(), element };

  if (tab && list) {
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    origin.tabs = {
      from: tabs.findIndex(item => item.ariaSelected === "true"),
      to: tabs.indexOf(tab),
    };
  } else if (isHint(hinted)) origin.hint = hinted;
  else if (element.closest('[data-slot="breadcrumb"],a[rel~="prev"]')) {
    origin.hint = "back";
  } else if (element.closest(NAVIGATION_SELECTOR)) origin.hint = "fade";

  return origin;
};

/**
 * Back plays the way there in reverse. A topic also shows its forum, but going
 * back to that forum returns the topic to its card.
 */
const sideOf = (
  record: EntryRecord | undefined,
  historyDelta: number,
): ItemSide | undefined => {
  if (!record?.itemSide || historyDelta >= 0) return record?.itemSide;

  return record.itemSide === "old" ? "new" : "old";
};

const transitionOf = (
  change: PageChange,
  origin: NavigationOrigin | undefined,
  previous?: PageTransition,
): null | PageTransition =>
  resolvePageTransition({
    fromPath: change.fromLocation.pathname,
    hint: origin?.hint,
    historyDelta: historyDeltaOf(change),
    previous,
    tabs: origin?.tabs,
    toPath: change.toLocation.pathname,
  });

/**
 * The browser half of page transitions: remembers what was clicked and how
 * each history entry was reached, and names the elements that take part while
 * a transition runs. One per page, installed by `PageTransitions`.
 */
export class PageTransitionRuntime {
  constructor(router: AnyRouter) {
    this.router = router;
  }
  private readonly named = new Set<HTMLElement>();
  private optedOut = false;
  private origin: NavigationOrigin | undefined;
  private pending: PendingTransition | undefined;
  private readonly records = new Map<string, EntryRecord>();
  private readonly router: AnyRouter;
  private startedAt = 0;
  private swipedBack = false;
  private waiting: MutationObserver | undefined;

  readonly onClick = (event: MouseEvent): void => {
    this.origin = originOf(event);
  };

  readonly onNavigate = (): void => {
    // The router forgets a navigation's own `viewTransition: false` before the
    // new page renders.
    this.optedOut = this.router.shouldViewTransition === false;
    const now = performance.now();
    if (this.origin && now - this.origin.at > CLICK_WINDOW_MS) {
      this.origin = undefined;
    }
    this.startedAt = this.origin?.at ?? now;
    // Enter in a command palette: there is no click to read.
    if (!this.origin && document.activeElement?.closest(NAVIGATION_SELECTOR)) {
      this.origin = {
        at: now,
        element: document.activeElement,
        hint: "fade",
      };
    }
  };

  readonly onPopState = (event: PopStateEvent): void => {
    this.origin = undefined;
    this.swipedBack = event.hasUAVisualTransition;
  };

  /** The new page is in the DOM and scrolled, and not captured yet. */
  readonly onRendered = (change: LocationChange): void => {
    const { origin, pending } = this;
    this.origin = undefined;
    this.pending = undefined;
    this.waiting?.disconnect();
    if (!isPageChange(change)) return;

    this.clearNames();
    const regionId =
      pending?.regionId ?? matchedRegion(this.router, change)?.id;
    if (regionId === undefined) {
      // Another layout: only the focus needs a place on the new page.
      this.moveFocus(document.querySelector("main") ?? document.body, change);

      return;
    }
    const region = regionById(regionId);
    if (region) {
      this.showPage(region, change, { origin, pending });
      if (!pending) this.playWithoutApi(region, change, origin);
    }
    this.followRegion(regionId, change, { origin, pending });
  };

  private clearNames(): void {
    for (const element of this.named) {
      element.style.viewTransitionName = "";
      element.style.removeProperty("view-transition-class");
    }
    this.named.clear();
    document.documentElement.style.removeProperty("--vitnode-page-old-top");
  }

  private clearWhenFinished(): void {
    const names = [...this.named];
    const check = () => {
      if (this.pending || !names.every(element => this.named.has(element))) {
        return;
      }
      if (document.documentElement.matches(":active-view-transition")) {
        requestAnimationFrame(check);
      } else this.clearNames();
    };
    requestAnimationFrame(check);
  }

  /**
   * Content behind a suspense boundary can commit right after its page, before
   * the browser captures it: name and focus the region that ends up on screen.
   */
  private followRegion(
    regionId: string,
    change: PageChange,
    navigation: RenderedNavigation,
  ): void {
    let current = regionById(regionId);
    const observer = new MutationObserver(() => {
      const region = regionById(regionId);
      if (!region || region === current) return;
      current = region;
      this.clearNames();
      this.showPage(region, change, navigation);
    });
    this.waiting = observer;
    observer.observe(document.body, { childList: true, subtree: true });
    window.setTimeout(() => observer.disconnect(), FREEZE_BUDGET_MS);
  }

  private isLate(): boolean {
    return performance.now() - this.startedAt > READY_BUDGET_MS;
  }

  /**
   * A click leaves focus on a link that is gone or belongs to the last page.
   * Move it to the new page's heading, or back to the item that was opened. A
   * page without a heading, such as an editor, takes the focus itself.
   */
  private moveFocus(region: HTMLElement, change: PageChange): void {
    if (change.toLocation.hash) return;
    const active = document.activeElement;
    if (active !== region && isShown(active)) {
      const isNested = !!region.parentElement?.closest("[data-page-region]");
      const isOverlay = !!active.closest("[data-base-ui-portal]");
      if (region.contains(active) || isNested || isOverlay) return;
    }

    const opened =
      historyDeltaOf(change) < 0
        ? openedLink(region, change.fromLocation.pathname)
        : undefined;
    const target = opened ?? region.querySelector<HTMLElement>("h1") ?? region;
    if (target !== opened) {
      target.tabIndex = -1;
      target.dataset.pageHeading = "";
    }
    target.focus({ preventScroll: true });
  }

  private name(element: HTMLElement, name: string, className?: string): void {
    element.style.viewTransitionName = name;
    if (className) {
      element.style.setProperty("view-transition-class", className);
    }
    this.named.add(element);
  }

  private nameFrame(region: HTMLElement): void {
    this.name(region, REGION_NAME);
    for (const [index, element] of [
      ...document.querySelectorAll<HTMLElement>(CHROME_SELECTOR),
    ].entries()) {
      if (region.contains(element) || element.contains(region)) continue;
      this.name(
        element,
        `vitnode-chrome-${element.dataset.pageChrome ?? index}`,
        "vitnode-chrome",
      );
    }
  }

  private nameNewParts(region: HTMLElement, pending: PendingTransition): void {
    const { item, itemIndexes, parts } = pending;
    if (!item) return;

    for (const [part, old] of parts) {
      const candidates = [
        ...region.querySelectorAll<HTMLElement>(
          item.side === "old"
            ? `[data-shared-page-part="${part}"]`
            : `[data-shared-item="${CSS.escape(item.path)}"][data-shared-part="${part}"]`,
        ),
      ];
      const element = [
        candidates[itemIndexes.get(part) ?? 0],
        ...candidates,
      ].find(candidate => candidate && isOnScreen(candidate));
      if (!element) continue;
      if (part === "title" && !isOneLine(element)) continue;
      const next = element.getBoundingClientRect();
      const ratio = next.width / next.height / (old.width / old.height);
      if (ratio > MAX_SHAPE_RATIO || ratio < 1 / MAX_SHAPE_RATIO) continue;
      this.namePart(element, part);
    }
  }

  private nameOldParts(
    region: HTMLElement,
    change: PageChange,
    pending: PendingTransition,
    { isLate, side }: { isLate: boolean; side: ItemSide | undefined },
  ): void {
    const { fromLocation, toLocation } = change;
    const items =
      side === "new"
        ? []
        : [
            ...region.querySelectorAll<HTMLElement>(
              `[data-shared-item="${CSS.escape(toLocation.pathname)}"]`,
            ),
          ];
    if (items.length > 0) {
      const scope = clickedCopy(items, this.origin?.element);
      for (const item of items) {
        const part = item.dataset.sharedPart;
        if (!part || pending.parts.has(part)) continue;
        if (!isOnScreen(item) || (scope && !scope.contains(item))) continue;
        if (part === "title" && !isOneLine(item)) continue;
        pending.parts.set(part, item.getBoundingClientRect());
        pending.itemIndexes.set(
          part,
          items
            .filter(other => other.dataset.sharedPart === part)
            .indexOf(item),
        );
        this.namePart(item, part);
      }
      pending.item = { path: toLocation.pathname, side: "old" };

      return;
    }

    // Only the way back is known to list this page's item, and a late page
    // slides for nothing less.
    if (isLate && historyDeltaOf(change) >= 0) return;
    for (const element of region.querySelectorAll<HTMLElement>(
      "[data-shared-page-part]",
    )) {
      const part = element.dataset.sharedPagePart;
      if (!part || pending.parts.has(part) || !isOnScreen(element)) continue;
      if (part === "title" && !isOneLine(element)) continue;
      pending.parts.set(part, element.getBoundingClientRect());
      this.namePart(element, part);
    }
    pending.item = { path: fromLocation.pathname, side: "new" };
  }

  private namePart(element: HTMLElement, part: string): void {
    this.name(element, `vitnode-shared-${part}`, "vitnode-shared");
  }

  /** Browsers without the View Transition API: only the new page moves. */
  private playWithoutApi(
    region: HTMLElement,
    change: PageChange,
    origin: NavigationOrigin | undefined,
  ): void {
    if (
      "startViewTransition" in document ||
      !this.router.options.defaultViewTransition ||
      this.optedOut ||
      prefersReducedMotion() ||
      typeof region.animate !== "function"
    ) {
      return;
    }
    const transition = transitionOf(change, origin);
    if (!transition) return;
    const start =
      transition.direction === "back"
        ? -FALLBACK_DISTANCE_PX
        : FALLBACK_DISTANCE_PX;
    region.animate(
      // No item travels here, so nothing makes up for a late slide.
      transition.kind === "fade" || this.isLate()
        ? { opacity: [0, 1] }
        : { opacity: [0, 1], translate: [`${start}px 0`, "0 0"] },
      { duration: FALLBACK_MS, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    );
  }

  private showPage(
    region: HTMLElement,
    change: PageChange,
    { origin, pending }: RenderedNavigation,
  ): void {
    if (!origin?.tabs) this.moveFocus(region, change);
    if (!pending) return;
    document.documentElement.style.setProperty(
      "--vitnode-page-old-top",
      `${pending.oldTop - region.getBoundingClientRect().top}px`,
    );
    this.nameFrame(region);
    this.nameNewParts(region, pending);
    this.clearWhenFinished();
  }

  /**
   * The browser stops painting until the new page has rendered. A page that
   * is still waiting for something by then comes in without a transition.
   */
  private skipWhenFrozen(pending: PendingTransition): void {
    window.setTimeout(() => {
      if (this.pending !== pending) return;
      document.activeViewTransition?.skipTransition();
    }, FREEZE_BUDGET_MS);
  }

  /**
   * Called right before the browser captures the old page. Answers the
   * transition's types, or `false` to swap without one.
   */
  begin(change: LocationChange): false | string[] {
    this.clearNames();
    this.pending = undefined;
    const swiped = this.swipedBack;
    this.swipedBack = false;
    // The swipe already moved the page into place: don't play it twice.
    if (swiped) return false;
    if (!isPageChange(change) || hasOpenOverlay()) {
      return [PAGE_VIEW_TRANSITION_TYPE];
    }
    const region = matchedRegion(this.router, change);
    if (!region) return [PAGE_VIEW_TRANSITION_TYPE];

    const { fromLocation, toLocation } = change;
    const historyDelta = historyDeltaOf(change);
    const record = this.records.get(
      entryKey(historyDelta < 0 ? fromLocation : toLocation),
    );
    const transition = transitionOf(change, this.origin, record);
    if (!transition) return false;

    const pending: PendingTransition = {
      itemIndexes: new Map(record?.itemIndexes),
      oldTop: region.element.getBoundingClientRect().top,
      parts: new Map(),
      regionId: region.id,
    };
    const isLate = this.isLate();
    const reducesMotion = prefersReducedMotion();
    if (transition.kind === "slide" && !reducesMotion) {
      this.nameOldParts(region.element, change, pending, {
        isLate,
        side: sideOf(record, historyDelta),
      });
    }
    const kind: PageTransitionKind =
      reducesMotion || (isLate && pending.parts.size === 0)
        ? "fade"
        : transition.kind;
    if (historyDelta >= 0 && !record) {
      this.records.set(entryKey(toLocation), {
        ...transition,
        itemIndexes: pending.itemIndexes,
        itemSide: pending.item?.side,
      });
    }

    this.pending = pending;
    this.nameFrame(region.element);
    this.skipWhenFrozen(pending);

    return [
      PAGE_VIEW_TRANSITION_TYPE,
      REGION_TYPE,
      `vitnode-${kind}`,
      `vitnode-${transition.direction}`,
    ];
  }

  destroy(): void {
    this.clearNames();
    this.pending = undefined;
    this.waiting?.disconnect();
  }
}
