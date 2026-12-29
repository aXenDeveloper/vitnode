const ITEM_SELECTOR =
  '[data-sidebar="menu-button"], [data-sidebar="menu-sub-button"]';
const ANIMATING_PANEL_SELECTOR = "[data-starting-style], [data-ending-style]";

// Only panels inside the area count: on mobile the whole sidebar sits in a sheet
// that carries the same attributes while it slides in.
const isShown = (area: HTMLElement, item: Element) => {
  if (item.getClientRects().length === 0) return false;
  const panel = item.closest(ANIMATING_PANEL_SELECTOR);

  return !panel || !area.contains(panel);
};

const findActiveItem = (area: HTMLElement) => {
  const activeItems = [
    ...area.querySelectorAll(`:is(${ITEM_SELECTOR})[data-active]`),
  ].filter(item => isShown(area, item));

  return (
    activeItems.find(item =>
      item.matches('[data-sidebar="menu-sub-button"]'),
    ) ??
    activeItems[0] ??
    null
  );
};

const itemOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest(ITEM_SELECTOR) : null;

const contains = (rect: DOMRect, x: number, y: number) =>
  x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

const itemAt = (area: HTMLElement, x: number, y: number) => {
  if (!contains(area.getBoundingClientRect(), x, y)) return null;

  return (
    [...area.querySelectorAll(ITEM_SELECTOR)].find(
      item =>
        isShown(area, item) && contains(item.getBoundingClientRect(), x, y),
    ) ?? null
  );
};

const createIndicator = (
  area: HTMLElement,
  indicator: HTMLElement,
  { isGliding }: { isGliding: boolean },
) => {
  const isActive = indicator.dataset.sidebar === "active-indicator";
  const setTransition = (property: string) => {
    if (isGliding) indicator.style.transitionProperty = property;
  };
  let current: Element | null = null;

  const measure = (item: Element) => {
    const rect = item.getBoundingClientRect();
    const origin = area.getBoundingClientRect();
    const width = item instanceof HTMLElement ? item.offsetWidth : rect.width;
    const height =
      item instanceof HTMLElement ? item.offsetHeight : rect.height;
    const left =
      rect.left + rect.width / 2 - width / 2 - origin.left - area.clientLeft;
    const top =
      rect.top + rect.height / 2 - height / 2 - origin.top - area.clientTop;

    return {
      height: `${height}px`,
      translate: `${left + area.scrollLeft}px ${top + area.scrollTop}px`,
      width: `${width}px`,
    };
  };

  const place = (box: ReturnType<typeof measure>) => {
    indicator.style.translate = box.translate;
    indicator.style.width = box.width;
    indicator.style.height = box.height;
  };

  const isPlacedAt = (box: ReturnType<typeof measure>) =>
    indicator.style.translate === box.translate &&
    indicator.style.width === box.width &&
    indicator.style.height === box.height;

  const setVisible = (isVisible: boolean) => {
    indicator.style.opacity = isVisible ? "1" : "0";
    indicator.toggleAttribute("data-hidden", !isVisible);
  };

  const show = (item: Element | null, isVisible = true) => {
    if (!item) {
      if (current) setTransition("opacity, scale");
      current = null;
      setVisible(false);

      return;
    }

    const box = measure(item);
    if (item === current) {
      if (!isPlacedAt(box)) {
        setTransition("scale");
        place(box);
      }
    } else {
      // Place the active marker immediately on mount and keyboard selection.
      if (isActive) {
        setTransition(current && !item.matches(":focus-visible") ? "" : "none");
      } else {
        setTransition(current ? "" : "opacity, scale");
      }
      current = item;
      place(box);
    }
    setVisible(isVisible);
  };

  const press = (item: Element | null) => {
    indicator.toggleAttribute(
      "data-pressed",
      item !== null &&
        item === current &&
        !indicator.hasAttribute("data-hidden"),
    );
  };

  return {
    get current() {
      return current;
    },
    press,
    show,
  };
};

export const glideSidebarIndicators = (
  area: HTMLElement,
  { glideActive = false }: { glideActive?: boolean } = {},
) => {
  const hoverElement = area.querySelector(
    ':scope > [data-sidebar="hover-indicator"]',
  );
  const activeElement = area.querySelector(
    ':scope > [data-sidebar="active-indicator"]',
  );
  if (
    !(hoverElement instanceof HTMLElement) ||
    !(activeElement instanceof HTMLElement)
  ) {
    return () => undefined;
  }

  const hover = createIndicator(area, hoverElement, { isGliding: true });
  const active = createIndicator(area, activeElement, {
    isGliding: glideActive,
  });
  let hoveredItem: Element | null = null;

  const press = (item: Element | null) => {
    hover.press(item);
    active.press(item);
  };

  const showHover = (item: Element | null) => {
    if (item !== hoveredItem) press(null);
    hoveredItem = item;
    hover.show(item, item !== active.current);
  };

  const sync = () => {
    const activeItem = findActiveItem(area);
    active.show(activeItem);
    showHover(hoveredItem?.isConnected ? hoveredItem : null);
  };

  const resizeObserver = new ResizeObserver(sync);
  const observeLayout = () => {
    resizeObserver.observe(area);
    area
      .querySelectorAll(
        `[data-sidebar="menu"], [data-sidebar="menu-sub"], ${ITEM_SELECTOR}`,
      )
      .forEach(element => {
        resizeObserver.observe(element);
      });
  };

  const mutationObserver = new MutationObserver(() => {
    observeLayout();
    sync();
  });
  mutationObserver.observe(area, {
    attributeFilter: [
      "data-active",
      "data-starting-style",
      "data-ending-style",
    ],
    attributes: true,
    childList: true,
    subtree: true,
  });

  const controller = new AbortController();
  const { signal } = controller;

  area.addEventListener(
    "pointerover",
    event => {
      const item = itemOf(event.target);
      if (item && event.pointerType === "mouse") showHover(item);
    },
    { signal },
  );
  area.addEventListener(
    "pointerdown",
    event => {
      if (event.button === 0) press(itemOf(event.target));
    },
    { signal },
  );
  for (const type of ["pointerup", "pointercancel"] as const) {
    area.addEventListener(
      type,
      () => {
        press(null);
      },
      { signal },
    );
  }
  document.addEventListener(
    "pointermove",
    event => {
      if (
        event.target === document.documentElement &&
        event.pointerType === "mouse"
      ) {
        showHover(itemAt(area, event.clientX, event.clientY));
      }
    },
    { signal },
  );
  area.addEventListener(
    "pointerleave",
    () => {
      showHover(null);
    },
    { signal },
  );
  area.addEventListener(
    "focusin",
    event => {
      if (
        event.target instanceof Element &&
        event.target.matches(":focus-visible")
      ) {
        showHover(itemOf(event.target));
      }
    },
    { signal },
  );
  area.addEventListener(
    "focusout",
    () => {
      if (!area.matches(":hover")) showHover(null);
    },
    { signal },
  );

  observeLayout();
  sync();
  area.dataset.glide = "";

  return () => {
    controller.abort();
    resizeObserver.disconnect();
    mutationObserver.disconnect();
    delete area.dataset.glide;
  };
};
