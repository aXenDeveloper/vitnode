/** What a loaded page says about itself. */
export interface PageFacts {
  /** What the buttons of a feature of `src/features` say, each once. */
  buttons: string[];
  /** Height of the whole page. */
  height: number;
  links: { href: string; text: string }[];
  /** How far the page scrolls sideways, and what makes it. */
  overflow: null | { element: string; pixels: number };
  url: string;
}

/**
 * Scrolls through the page once, so that lazy images load and sections that
 * appear on scroll are there, and waits for running animations.
 *
 * Runs in the page: it is sent as text and can use nothing from this module.
 */
export const revealPage = async (height: number): Promise<void> => {
  const pause = async (ms: number) =>
    new Promise(resolve => setTimeout(resolve, ms));
  await Promise.race([document.fonts.ready, pause(2000)]);
  const end = Math.min(document.documentElement.scrollHeight, height);
  for (let y = window.innerHeight; y < end; y += window.innerHeight) {
    window.scrollTo({ behavior: "instant", top: y });
    await pause(60);
  }
  window.scrollTo({ behavior: "instant", top: 0 });
  await pause(60);
  const animations = document.getAnimations().filter(animation => {
    const end = animation.effect?.getComputedTiming().endTime;

    return typeof end === "number" && Number.isFinite(end);
  });
  const images = [...document.images].filter(
    image => !image.complete && image.getBoundingClientRect().top < height,
  );
  await Promise.race([
    Promise.allSettled([
      ...animations.map(async animation => animation.finished),
      ...images.map(async image => image.decode()),
    ]),
    pause(1500),
  ]);
};

/**
 * Waits until no placeholder of loading content is left, for 6 seconds at most:
 * a list loads the rest of a row once the row comes into view. Runs in the page.
 */
export const loadedRows = async (): Promise<void> => {
  const end = performance.now() + 6000;
  const isLoading = () =>
    [...document.querySelectorAll('[data-slot="skeleton"]')].some(
      element => element.getClientRects().length > 0,
    );
  while (performance.now() < end && isLoading()) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
};

/**
 * The height of the page once the browser has drawn it twice. Runs in the page.
 * A list that measures its rows places them a frame after a change.
 */
export const drawnHeight = async (): Promise<number> => {
  await Promise.race([
    new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }),
    new Promise(resolve => setTimeout(resolve, 1000)),
  ]);

  return document.documentElement.scrollHeight;
};

/**
 * Opens a form that adds a row to a feature of `src/features`, and waits until
 * it stands still: the first of each table, by `index`. Runs in the page.
 * Resolves with the table, or `null` when there is no such form.
 */
export const openFeatureForm = async (
  index: number,
): Promise<null | string> => {
  const forms = new Map<string, HTMLButtonElement>();
  for (const element of document.querySelectorAll<HTMLButtonElement>(
    "[data-feature-create]",
  )) {
    const table = element.dataset.featureCreate ?? "";
    if (!element.disabled && element.checkVisibility() && !forms.has(table)) {
      forms.set(table, element);
    }
  }
  const found = [...forms].at(index);
  if (!found) return null;
  const pause = async (ms: number) =>
    new Promise(resolve => setTimeout(resolve, ms));
  found[1].click();
  await pause(150);
  const endless = (animation: Animation) =>
    animation.effect?.getComputedTiming().endTime === Infinity;
  await Promise.race([
    Promise.allSettled(
      document
        .getAnimations()
        .filter(animation => !endless(animation))
        .map(async animation => animation.finished),
    ),
    pause(1500),
  ]);

  return document.querySelector("[role=dialog]") === null ? null : found[0];
};

/** Waits until the form is closed, for a second at most. Runs in the page. */
export const formClosed = async (): Promise<void> => {
  const end = performance.now() + 1000;
  while (
    performance.now() < end &&
    document.querySelector("[role=dialog]") !== null
  ) {
    await new Promise(resolve => setTimeout(resolve, 30));
  }
};

/** The addresses of the images on show that did not load. Runs in the page. */
export const findBrokenImages = async (): Promise<string[]> => {
  const addressOf = (image: HTMLImageElement) =>
    image.getAttribute("src") === ""
      ? "an empty src"
      : image.currentSrc || image.src;
  const suspects = [...document.images].filter(
    image =>
      image.complete &&
      image.naturalWidth === 0 &&
      addressOf(image) !== "" &&
      image.getClientRects().length > 0,
  );
  const broken = await Promise.all(
    suspects.map(async image =>
      // A drawing without a size of its own has no width either, but decodes.
      Promise.race([
        image.decode().then(
          () => [],
          () => [addressOf(image)],
        ),
        new Promise<string[]>(resolve => setTimeout(() => resolve([]), 1000)),
      ]),
    ),
  );

  return [...new Set(broken.flat())];
};

/** Reads the facts of a page. Runs in the page, like {@link revealPage}. */
export const readPage = (): PageFacts => {
  const root = document.documentElement;
  const width = root.clientWidth;

  const describe = (element: Element): string => {
    const classes = [...element.classList].slice(0, 4).join(".");
    const text = (element.textContent ?? "").trim().replace(/\s+/g, " ");

    return [
      `<${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}${classes ? `.${classes}` : ""}>`,
      text ? `"${text.slice(0, 40)}${text.length > 40 ? "…" : ""}"` : "",
    ]
      .filter(Boolean)
      .join(" ");
  };

  const findOverflow = (): PageFacts["overflow"] => {
    const pixels = root.scrollWidth - width;
    if (pixels <= 1) return null;
    const styles = [root, document.body].map(
      element => getComputedStyle(element).overflowX,
    );
    // Cut off on purpose: nothing scrolls.
    if (styles.some(value => value === "hidden" || value === "clip")) {
      return null;
    }

    const sticksOut = (element: Element): boolean => {
      const box = element.getBoundingClientRect();

      return box.width > 0 && box.right + window.scrollX > width + 1;
    };
    const isContained = (element: Element): boolean => {
      for (
        let parent = element.parentElement;
        parent && parent !== document.body;
        parent = parent.parentElement
      ) {
        if (getComputedStyle(parent).overflowX !== "visible") return true;
      }

      return false;
    };
    const right = (element: Element) => element.getBoundingClientRect().right;
    const wide = [...document.body.querySelectorAll("*")]
      .filter(element => sticksOut(element) && !isContained(element))
      .sort((a, b) => right(b) - right(a));
    // A block never outgrows its parent by itself, so the outermost one that
    // sticks out is the cause, or the grid or flex item its content stretches.
    const cause = wide.find(
      element => !element.parentElement || !sticksOut(element.parentElement),
    );
    const content = wide.find(
      element =>
        element !== cause &&
        (cause?.contains(element) ?? false) &&
        (element.matches("table,pre,img,video,iframe,canvas,input,textarea") ||
          getComputedStyle(element).whiteSpace === "nowrap"),
    );

    return {
      element: cause
        ? `${describe(cause)}${content ? `, stretched by ${describe(content)}` : ""}`
        : "an element outside the page",
      pixels: Math.round(pixels),
    };
  };

  // A guest's buttons lead to the sign-in page. Filters and menus do nothing.
  const buttons = [
    ...document.querySelectorAll(
      "[data-feature] button:not([aria-pressed],[role]), [data-feature] a[href*='/login']",
    ),
  ]
    .filter(element => element.checkVisibility())
    .map(element => (element.textContent ?? "").trim().replace(/\s+/g, " "))
    .filter(text => text !== "" && text.length <= 40);

  return {
    buttons: [...new Set(buttons)],
    height: Math.max(root.scrollHeight, document.body.scrollHeight),
    links: [...document.querySelectorAll<HTMLAnchorElement>("a[href]")]
      .filter(link => !link.hasAttribute("download"))
      .map(link => ({
        href: link.href,
        text: (
          link.textContent.trim() ||
          (link.getAttribute("aria-label") ?? "")
        )
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 40),
      })),
    overflow: findOverflow(),
    url: location.href,
  };
};

/** The expression that calls a function of this file in a page. */
export const callInPage = (
  script: (...args: never[]) => unknown,
  ...args: readonly number[]
): string => `(${script.toString()})(${args.join(",")})`;
