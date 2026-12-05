import type { CSSProperties } from "react";

/**
 * Shared-element morphs between forum pages, on top of the router's view
 * transitions: a topic's title and avatar (`topic`) and a forum's icon, name
 * and cover (`forum`) move from where the reader clicked into the page they
 * open, and back.
 *
 * The parts carry their `view-transition-name` all the time, but the names
 * only count while `<html data-forum-morph>` names their kind - set just
 * before such a navigation, removed once its transition is over. Any other
 * navigation leaves them inert, so nothing flies on its own.
 */
export type MorphKind = "forum" | "topic";

const ATTRIBUTE = "data-forum-morph";
const SCALE_VAR = "--forum-morph-text-scale";
const MORPH_CLASS = "vitnode-forum-morph";
const TEXT_CLASS = "vitnode-forum-morph-text";
const COVER_CLASS = "vitnode-forum-morph-cover";
const MEDIA_CLASS = "vitnode-forum-morph-media";
const SWAP_CLASS = "vitnode-forum-morph-swap";
const RADIUS_FROM_VAR = "--forum-morph-radius-from";
const RADIUS_TO_VAR = "--forum-morph-radius-to";
/** `/forum` or `/forum/<slug>`, with or without a locale before it. */
const FEED_PATH = /\/forum(?:\/[^/]+)?\/?$/;

let settling: AbortController | null = null;

/** A feed (the forum home or one forum's page), by its path. */
export const isFeedPath = (pathname: string) => FEED_PATH.test(pathname);

/** A morph is about to run: a click started one, the navigation follows. */
export const isMorphPending = () =>
  document.documentElement.hasAttribute(ATTRIBUTE);

export const remToPx = (rem: number) =>
  rem * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

export const fontSizeOf = (element: Element | null | undefined) =>
  element instanceof HTMLElement
    ? Number.parseFloat(getComputedStyle(element).fontSize)
    : Number.NaN;

/**
 * A part's name and classes: `text` scales by font size, `cover` crops under
 * a card's top corners, `media` crops and rounds its corners from one page's
 * radius to the other's, `swap` lays the new snapshot over the old instead of
 * cross-fading them (a translucent part becoming a solid one).
 */
export const morphStyle = (
  name: string,
  variant?: "cover" | "media" | "swap" | "text",
): CSSProperties => ({
  viewTransitionClass: [
    MORPH_CLASS,
    variant === "text" ? TEXT_CLASS : null,
    variant === "cover" ? COVER_CLASS : null,
    variant === "media" ? MEDIA_CLASS : null,
    variant === "swap" ? SWAP_CLASS : null,
  ]
    .filter(Boolean)
    .join(" "),
  viewTransitionName: name,
});

export const nameElement = (element: Element | null, style: CSSProperties) => {
  if (!(element instanceof HTMLElement)) return;

  element.style.viewTransitionName = style.viewTransitionName ?? "";
  element.style.viewTransitionClass = style.viewTransitionClass ?? "";
};

/** Clears names set by hand on the page, before naming the clicked parts. */
export const unnameAll = (selector: string) => {
  for (const element of document.querySelectorAll<HTMLElement>(selector)) {
    element.style.removeProperty("view-transition-name");
    element.style.removeProperty("view-transition-class");
  }
};

const hasTransitionAnimations = () =>
  document
    .getAnimations()
    .some(animation =>
      (animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith(
        "::view-transition",
      ),
    );

/**
 * Resolves once the running view transition is torn down. Its snapshots
 * outlive their last `animationend` by a frame, and changing their styles
 * before then restarts their animations - a flash.
 */
const transitionTornDown = async (): Promise<void> => {
  const active = (
    document as Document & { activeViewTransition?: null | ViewTransition }
  ).activeViewTransition;
  if (active) {
    await active.finished.catch(() => undefined);

    return;
  }

  await new Promise<void>(resolve => {
    const check = () => {
      if (hasTransitionAnimations()) requestAnimationFrame(check);
      else resolve();
    };
    requestAnimationFrame(check);
  });
};

/**
 * Turns the names of `kind` on for the next view transition and off once it
 * is over. `text` gives the font sizes of the text part on the page being
 * left and the one being opened, so the text grows or shrinks by their ratio;
 * `radius` the corner radius of a `media` part on each of them.
 * Without view transitions (reduced motion, an old browser) nothing animates,
 * so a leftover attribute changes nothing.
 */
export const startMorph = (
  kind: MorphKind,
  {
    from = 1,
    radius,
    to = 1,
  }: {
    from?: number;
    radius?: { from: string; to: string };
    to?: number;
  } = {},
) => {
  const root = document.documentElement;
  settling?.abort();
  const controller = new AbortController();
  settling = controller;
  const scale = from > 0 && to > 0 ? to / from : 1;
  const variables: Record<string, string | undefined> = {
    [RADIUS_FROM_VAR]: radius?.from,
    [RADIUS_TO_VAR]: radius?.to,
    [SCALE_VAR]: String(scale),
  };
  root.setAttribute(ATTRIBUTE, kind);
  for (const [variable, value] of Object.entries(variables)) {
    if (value === undefined) root.style.removeProperty(variable);
    else root.style.setProperty(variable, value);
  }

  // The first animation of the transition to end - whichever it is - starts
  // the wait for the whole transition to be over.
  const settle = (event: AnimationEvent) => {
    if (!event.pseudoElement.startsWith("::view-transition")) return;
    controller.abort();
    void transitionTornDown().then(() => {
      if (settling !== controller) return;
      root.removeAttribute(ATTRIBUTE);
      for (const variable of Object.keys(variables)) {
        root.style.removeProperty(variable);
      }
    });
  };
  root.addEventListener("animationend", settle, { signal: controller.signal });
  root.addEventListener("animationcancel", settle, {
    signal: controller.signal,
  });
};

const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/*
 * A text part grows (or shrinks) by the ratio of the two font sizes from its
 * top-start corner, so both snapshots are the same size at every moment and
 * the text never stretches. The old one fades out early, before the two line
 * breaks can disagree on screen. Covers keep their crop as the box changes
 * shape. The page cross-fades in step with the morph.
 */
const css = `
:root {
  --forum-morph-origin: top left;
}

:root[dir="rtl"] {
  --forum-morph-origin: top right;
}

html:not([${ATTRIBUTE}="topic"]) [data-topic-morph],
html:not([${ATTRIBUTE}="forum"]) [data-forum-part] {
  view-transition-name: none !important;
}

/* A hover underline is not part of the text. */
html[${ATTRIBUTE}] :is([data-topic-morph], [data-forum-part]),
html[${ATTRIBUTE}] :is([data-topic-morph], [data-forum-part]) a {
  text-decoration: none;
}

html[${ATTRIBUTE}] {
  &::view-transition-old(root),
  &::view-transition-new(root) {
    animation-duration: 300ms;
    animation-timing-function: ${EASE};
  }
}

::view-transition-group(*.${MORPH_CLASS}) {
  animation-duration: 300ms;
  animation-timing-function: ${EASE};
}

::view-transition-old(*.${MORPH_CLASS}),
::view-transition-new(*.${MORPH_CLASS}) {
  animation-duration: 300ms;
}

/* Both covers sit under a card's rounded top corners, which clip them. */
::view-transition-image-pair(*.${COVER_CLASS}) {
  overflow: clip;
  border-start-start-radius: 1rem;
  border-start-end-radius: 1rem;
}

@keyframes forum-morph-radius {
  from {
    border-radius: var(${RADIUS_FROM_VAR}, 0);
  }
  to {
    border-radius: var(${RADIUS_TO_VAR}, 0);
  }
}

/* A picture's tile and the picture itself have different crops and
   corners: both snapshots cover the moving box, clipped to its corners. */
::view-transition-image-pair(*.${MEDIA_CLASS}) {
  overflow: clip;
  animation: forum-morph-radius 300ms ${EASE} both;
}

::view-transition-old(*.${COVER_CLASS}),
::view-transition-new(*.${COVER_CLASS}),
::view-transition-old(*.${MEDIA_CLASS}),
::view-transition-new(*.${MEDIA_CLASS}) {
  height: 100%;
  object-fit: cover;
}

::view-transition-old(*.${TEXT_CLASS}),
::view-transition-new(*.${TEXT_CLASS}) {
  inline-size: auto;
  block-size: auto;
  transform-origin: var(--forum-morph-origin);
}

@keyframes forum-morph-fade-in {
  from {
    opacity: 0;
  }
}

@keyframes forum-morph-fade-out {
  to {
    opacity: 0;
  }
}

@keyframes forum-morph-text-out {
  to {
    scale: var(${SCALE_VAR});
  }
}

@keyframes forum-morph-text-in {
  from {
    scale: calc(1 / var(${SCALE_VAR}));
  }
}

::view-transition-old(*.${TEXT_CLASS}) {
  animation:
    forum-morph-text-out 300ms ${EASE} both,
    forum-morph-fade-out 90ms ease-out both;
}

::view-transition-new(*.${TEXT_CLASS}) {
  animation:
    forum-morph-text-in 300ms ${EASE} both,
    forum-morph-fade-in 180ms ease-out 30ms both;
}

/* A translucent part and a solid one (a tinted icon and its tile) can't
   cross-fade additively: their opacities add up short of 1, so the page shows
   through until the last frame, then snaps solid. The new one fades in on
   top instead, and the old one goes only once it is covered. */
::view-transition-old(*.${SWAP_CLASS}) {
  animation: forum-morph-fade-out 90ms ease-out 90ms both;
}

::view-transition-new(*.${SWAP_CLASS}) {
  animation: forum-morph-fade-in 90ms ease-out both;
}

/* No partner on the other page: just leave, or arrive. */
::view-transition-old(*.${MORPH_CLASS}):only-child {
  animation: forum-morph-fade-out 90ms ease-out both;
}

::view-transition-new(*.${MORPH_CLASS}):only-child {
  animation: forum-morph-fade-in 180ms ease-out both;
}
`;

/** The morphs' styles; render it on every page that has parts. */
export const MorphStyles = () => (
  <style href="vitnode-forum-view-morph" precedence="vitnode-forum">
    {css}
  </style>
);
