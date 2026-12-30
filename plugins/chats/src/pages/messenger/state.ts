import type { InboxFilter } from "@/contract/conversations";

import { createStore, useStore } from "@/client/store";
import { onViewerChange } from "@/client/viewer";

/** The list a `/chats` address belongs to. */
export type ListKind = "archived" | "inbox" | "requests";
export type SidePane = "details" | "search";

interface MessengerView {
  /** Which conversations the inbox shows. */
  filter: Exclude<InboxFilter, "archived" | "requests">;
  /** The list a conversation was opened from, which is where "back" goes. */
  list: ListKind;
  search: Readonly<Record<ListKind, string>>;
  /** Beside the conversation on wide screens; it stays while another one opens. */
  side: null | SidePane;
}

const INITIAL: MessengerView = {
  filter: "all",
  list: "inbox",
  search: { archived: "", inbox: "", requests: "" },
  side: null,
};
const store = createStore<MessengerView>(INITIAL);
// Beside the store: scrolling must not render anything.
const scrollTops = new Map<ListKind, number>();
onViewerChange(() => {
  scrollTops.clear();
  store.set(INITIAL);
});

export const messengerView = (): MessengerView => store.get();
export const useMessengerView = (): MessengerView =>
  useStore(store, view => view, INITIAL);
export const setMessengerView = (
  change: Partial<Pick<MessengerView, "list" | "side">>,
): void => {
  store.set(view => ({ ...view, ...change }));
};

export const listScrollTop = (list: ListKind): number =>
  scrollTops.get(list) ?? 0;
export const setListScrollTop = (list: ListKind, top: number): void => {
  scrollTops.set(list, top);
};

/** Another filter starts at the top of its list. */
export const setInboxFilter = (filter: MessengerView["filter"]): void => {
  scrollTops.delete("inbox");
  store.set(view => ({ ...view, filter }));
};

/** So does another search. */
export const setListSearch = (list: ListKind, search: string): void => {
  if (store.get().search[list] === search) return;
  scrollTops.delete(list);
  store.set(view => ({ ...view, search: { ...view.search, [list]: search } }));
};

export const LIST_HREF: Record<ListKind, string> = {
  archived: "/chats/archived",
  inbox: "/chats",
  requests: "/chats/requests",
};

/** The list an address shows, or `null` for a conversation or the settings. */
export const listOf = (pathname: string): ListKind | null => {
  const path = pathname.replace(/\/+$/, "");
  if (path.endsWith("/chats/requests")) return "requests";
  if (path.endsWith("/chats/archived")) return "archived";

  return path.endsWith("/chats") ? "inbox" : null;
};

export const conversationOf = (pathname: string): null | number => {
  const id = Number(/\/chats\/(\d{1,15})\/?$/.exec(pathname)?.[1]);

  return Number.isSafeInteger(id) && id > 0 ? id : null;
};
