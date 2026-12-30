import type { ContentReference } from "@/contract/messages";

import { createStore, useStore } from "@/client/store";
import { onViewerChange } from "@/client/viewer";

/** What the member is sending: a page known to the site, or just a link. */
export interface SharedPage {
  content?: ContentReference;
  title: string;
  url: string;
}

const store = createStore<null | SharedPage>(null);
onViewerChange(() => {
  store.set(null);
});

/** Asks where to send a page. The dialog is in the overlay, so the menu it came from can close. */
export const shareInChat = (page: null | SharedPage): void => {
  store.set(page);
};

export const useSharedPage = (): null | SharedPage =>
  useStore(store, page => page, null);
