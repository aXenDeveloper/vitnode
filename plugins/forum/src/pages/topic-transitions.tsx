import type { CSSProperties, MouseEvent } from "react";

import { INTERACTIVE } from "./feed-card-open";
import {
  fontSizeOf,
  isFeedPath,
  isMorphPending,
  morphStyle,
  nameElement,
  remToPx,
  startMorph,
  unnameAll,
} from "./view-morph";

/**
 * Opening a topic from a feed card morphs the card's title and author avatar
 * into the topic page's; going back to a feed morphs them into the same card.
 * A name may appear once per page, so on the feed only the card being opened
 * (or the one last opened, on the way back) carries it.
 */
const MORPH_SELECTOR = "[data-topic-morph]";

const state = {
  /** Whether the card opened showed a picture; unknown on a direct visit. */
  cardHasPicture: null as boolean | null,
  topicId: null as null | number,
};

export const topicTitleTransition = (topicId: number) =>
  morphStyle(`vitnode-forum-topic-title-${topicId}`, "text");

export const topicAvatarTransition = (topicId: number) =>
  morphStyle(`vitnode-forum-topic-avatar-${topicId}`);

const mediaMorph = (topicId: number) =>
  morphStyle(`vitnode-forum-topic-media-${topicId}`, "media");

/** The card's picture box is `rounded-xl`, the topic's picture `rounded-md`. */
const CARD_RADIUS = "var(--radius-xl)";
const PAGE_RADIUS = "var(--radius-md)";

/** The card title's `text-xl`, and the page title's `text-3xl md:text-4xl`. */
const cardTitlePx = () => remToPx(1.25);
const pageTitlePx = () =>
  remToPx(window.matchMedia("(width >= 48rem)").matches ? 2.25 : 1.875);

/** The card's title, named only when it is the topic the reader came from. */
export const topicCardTitleTransition = (
  topicId: number,
): CSSProperties | undefined =>
  state.topicId === topicId ? topicTitleTransition(topicId) : undefined;

/** The card's author avatar, named like its title. */
export const topicCardAvatarTransition = (
  topicId: number,
): CSSProperties | undefined =>
  state.topicId === topicId ? topicAvatarTransition(topicId) : undefined;

/**
 * The card's first picture, named like its title. The tile around it carries
 * the name: the lightbox names the picture itself while it is open.
 */
export const topicCardMediaPart = (topicId: number) => ({
  "data-topic-morph": "media",
  style: state.topicId === topicId ? mediaMorph(topicId) : undefined,
});

/**
 * Names the first picture of the topic page's body - the one its feed card
 * shows first - and loads it right away, so the morph lands on the picture
 * rather than on its placeholder. Run on every render of the body: a
 * re-render (a translation) may replace the picture.
 */
export const nameTopicPicture = (body: HTMLElement | null, topicId: number) => {
  // Without a picture on the card there is nothing to morph from, and a part
  // only the new page has is drawn over every other part.
  if (state.cardHasPicture === false) return;
  const picture = body?.querySelector("img");
  const box = picture?.parentElement;
  if (!picture || !box) return;

  picture.loading = "eager";
  box.dataset.topicMorph = "media";
  nameElement(box, mediaMorph(topicId));
};

/** Called by the topic page, so going back morphs into its card. */
export const rememberTopic = (topicId: number) => {
  state.topicId = topicId;
};

/**
 * Called by the topic page on every navigation it starts: heading for a feed,
 * the title and avatar morph back into the card they came from.
 */
export const morphTopicBack = (pathname: string) => {
  if (isMorphPending() || !isFeedPath(pathname)) return;

  startMorph("topic", {
    from: fontSizeOf(document.querySelector("h1[data-topic-morph]")),
    radius: { from: PAGE_RADIUS, to: CARD_RADIUS },
    to: cardTitlePx(),
  });
};

/**
 * The card's click (capture phase): a plain click that opens the topic - its
 * title link or the card itself - names this card's parts, and no other
 * card's, and starts the morph. Other links (the comments, a forum) and
 * new-tab clicks leave the names inert.
 */
export const morphTopicCard = (
  event: MouseEvent<HTMLElement>,
  topicId: number,
) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
  const target = event.target as Element;
  const link = target.closest("a");
  const opensTopic = link
    ? link.hasAttribute("data-card-link")
    : !target.closest(INTERACTIVE);
  if (!opensTopic) return;

  state.topicId = topicId;
  unnameAll(MORPH_SELECTOR);
  const card = event.currentTarget;
  state.cardHasPicture =
    card.querySelector("[data-topic-morph='media']") !== null;
  const title = card.querySelector("[data-topic-morph='title']");
  nameElement(title, topicTitleTransition(topicId));
  nameElement(
    card.querySelector("[data-topic-morph='avatar']"),
    topicAvatarTransition(topicId),
  );
  nameElement(
    card.querySelector("[data-topic-morph='media']"),
    mediaMorph(topicId),
  );
  startMorph("topic", {
    from: fontSizeOf(title),
    radius: { from: CARD_RADIUS, to: PAGE_RADIUS },
    to: pageTitlePx(),
  });
};
