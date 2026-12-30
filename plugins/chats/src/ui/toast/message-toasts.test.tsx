import { expect, it, vi } from "vitest";

import { noteRevoked } from "@/client/live-store";

import { showMessageToast, toastCount } from "./message-toasts";

it("takes the toast away with the access to its conversation", () => {
  for (const conversationId of [5, 6]) {
    showMessageToast(
      {
        avatar: {
          conversation: { avatarUrl: null, kind: "group", peerId: null },
          people: {},
        },
        conversationId,
        description: "Hello",
        onOpen: vi.fn(),
        position: "top-right",
        texts: { close: "Close", markRead: "Read", open: "Reply" },
        title: "Tasting",
      },
      2,
    );
  }
  noteRevoked(5);

  expect(toastCount(5)).toBe(0);
  expect(toastCount(6)).toBe(2);
});
