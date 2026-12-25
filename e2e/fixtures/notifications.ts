import type { Page } from "@playwright/test";

import { type Account, CORE } from "./site.ts";

/** The bell in the header. Its name carries the unread count. */
export const bellOf = (page: Page, unread: number) =>
  page.getByRole("banner").getByRole("button", {
    exact: true,
    name:
      unread === 0
        ? "Notifications"
        : `Notifications, ${String(unread)} unread`,
  });

/** The inbox that opens under the bell. */
export const inboxOf = (page: Page) =>
  page.getByRole("dialog", { name: "Notifications" });

/** What the server counts for a member, whatever a page shows. */
export const unreadOf = async ({ api }: Account): Promise<number> => {
  const { unread } = await api.send<{ unread: number }>(
    "GET",
    `${CORE}/notifications/state`,
  );

  return unread;
};

interface InboxItem {
  eventCount: number;
  title: string;
  unread: boolean;
}

/** Every stored notification about replies, read ones included. */
export const repliesOf = async ({ api }: Account): Promise<InboxItem[]> => {
  const { items } = await api.send<{ items: InboxItem[] }>(
    "GET",
    `${CORE}/notifications?type=forum.comment_reply`,
  );

  return items;
};
