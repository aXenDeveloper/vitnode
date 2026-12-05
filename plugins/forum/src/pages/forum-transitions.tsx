import type { CSSProperties, MouseEvent } from "react";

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
 * Opening a forum morphs its icon and name - and from the sidebar's hover
 * card, its cover - from where the reader clicked into the forum page's
 * header; going back morphs them into the same place.
 *
 * Where a forum shows up as a link is its scope (`data-forum-scope`, with
 * `data-forum-id`); its parts inside carry `data-forum-part`. A click names
 * the clicked scope's parts only; on the way back the remembered scope names
 * them as it renders.
 */
export type ForumScope =
  /** A topic's forum label on a feed card; `key` is the topic. */
  | "card"
  /** The sidebar tree's hover card. */
  | "hover"
  /** A row of the subforum list. */
  | "list"
  /** The forum pills above the feed on small screens. */
  | "pill"
  /** A row of the sidebar tree. */
  | "tree";

export type ForumPart = "cover" | "icon" | "name";

const PART_SELECTOR = "[data-forum-part]";

/** Where each scope's morph lands on the way back: the hover card is gone. */
const RETURN_SCOPES: Record<ForumScope, readonly ForumScope[]> = {
  card: ["card"],
  hover: ["pill", "tree"],
  list: ["list"],
  pill: ["pill", "tree"],
  tree: ["pill", "tree"],
};

const state = {
  forum: null as null | {
    id: number;
    key?: number;
    /** The font size of the name the way back lands on. */
    returnPx: number;
    scope: ForumScope;
  },
};

const partMorph = (forumId: number, part: ForumPart) =>
  morphStyle(
    `vitnode-forum-${part}-${forumId}`,
    part === "name" ? "text" : part === "cover" ? "cover" : "swap",
  );

/** The forum page header's `text-3xl` name. */
const headerNamePx = () => remToPx(1.875);

/**
 * Props for a forum part in the forum page's header, named while the forum is
 * the one being opened or left - not a parent the reader returns to.
 *
 * The cover is named only when it came from the hover card, the one place
 * with a cover of its own. A part with no partner on the other page would
 * still be a group of its own, and one that only the new page has is drawn
 * over every other part: the cover would cover the icon tile until the last
 * frame, then drop behind it.
 */
export const forumHeaderPart = (
  forumId: number,
  part: ForumPart,
): { "data-forum-part": ForumPart; style?: CSSProperties } => {
  const from = state.forum;
  const named =
    from?.id === forumId && (part !== "cover" || from.scope === "hover");

  return {
    "data-forum-part": part,
    style: named ? partMorph(forumId, part) : undefined,
  };
};

/**
 * Props for a forum part where the forum is a link: named only when it is
 * where the reader came from, for the way back.
 */
export const forumLinkPart = (
  { forumId, key, scope }: { forumId: number; key?: number; scope: ForumScope },
  part: ForumPart,
): { "data-forum-part": ForumPart; style?: CSSProperties } => {
  const from = state.forum;
  const returning =
    from?.id === forumId &&
    RETURN_SCOPES[from.scope].includes(scope) &&
    (scope !== "card" || from.key === key);

  return {
    "data-forum-part": part,
    style: returning ? partMorph(forumId, part) : undefined,
  };
};

/** Props for the element around a forum's parts where it is a link. */
export const forumScope = (forumId: number, scope: ForumScope) => ({
  "data-forum-id": forumId,
  "data-forum-scope": scope,
});

const scopeElement = (forumId: number, scope: ForumScope) =>
  [
    ...document.querySelectorAll(
      `[data-forum-scope="${scope}"][data-forum-id="${forumId}"]`,
    ),
  ].find(element => !element.closest("[inert]") && element.checkVisibility());

const partOf = (scope: Element | undefined, part: ForumPart) =>
  scope?.querySelector(`[data-forum-part="${part}"]`) ?? null;

/**
 * A link's click: a plain click names the clicked forum's parts - those of
 * the sidebar's hover card when it is open for that forum - and starts the
 * morph into the forum page.
 */
export const morphForum = (
  event: MouseEvent<HTMLElement>,
  forumId: number,
  { key, scope }: { key?: number; scope: ForumScope },
) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
  const clicked = event.currentTarget.closest("[data-forum-scope]");
  if (!clicked) return;

  const hover = scope === "tree" ? scopeElement(forumId, "hover") : undefined;
  const source = hover ?? clicked;
  const sourceScope = hover ? "hover" : scope;
  const name = partOf(source, "name");
  const landing = hover ? partOf(scopeElement(forumId, "tree"), "name") : name;

  state.forum = {
    id: forumId,
    key,
    returnPx: fontSizeOf(landing),
    scope: sourceScope,
  };
  unnameAll(PART_SELECTOR);
  for (const part of ["cover", "icon", "name"] as const) {
    nameElement(partOf(source, part), partMorph(forumId, part));
  }
  startMorph("forum", { from: fontSizeOf(name), to: headerNamePx() });
};

/**
 * Called by the forum page on every navigation it starts: heading for a feed
 * - the forum home, or the parent forum - its icon and name morph back into
 * the link they came from.
 */
export const morphForumBack = (forumId: number, pathname: string) => {
  const from = state.forum;
  if (isMorphPending() || from?.id !== forumId || !isFeedPath(pathname)) {
    return;
  }

  // Nothing on the way back has a cover: it leaves with the page.
  unnameAll("[data-forum-part='cover']");
  startMorph("forum", {
    from: fontSizeOf(document.querySelector("h1[data-forum-part='name']")),
    to: from.returnPx,
  });
};
