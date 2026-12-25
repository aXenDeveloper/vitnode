import type { InboxFilter } from "@/contract/conversations";

import { createStore, useStore } from "@/client/store";
import { onViewerChange } from "@/client/viewer";

/** What the Messages panel shows. Kept while it is closed, so coming back to it returns to the same place. */
interface InboxView {
  filter: Exclude<InboxFilter, "archived">;
  /** On phones, the sheet a thread goes back to is open. */
  isSheetOpen: boolean;
  search: string;
}

const INITIAL: InboxView = { filter: "all", isSheetOpen: false, search: "" };
const store = createStore<InboxView>(INITIAL);
let scrollTop = 0;
onViewerChange(() => {
  scrollTop = 0;
  store.set(INITIAL);
});

export const useInboxView = (): InboxView =>
  useStore(store, view => view, INITIAL);

/** Another filter or search starts at the top of its list. */
export const setInboxView = (
  change: Partial<Pick<InboxView, "filter" | "search">>,
): void => {
  scrollTop = 0;
  store.set(view => ({ ...view, ...change }));
};

export const setInboxSheetOpen = (isSheetOpen: boolean): void => {
  store.set(view => ({ ...view, isSheetOpen }));
};

export const inboxScrollTop = (): number => scrollTop;
export const keepInboxScrollTop = (value: number): void => {
  scrollTop = value;
};
