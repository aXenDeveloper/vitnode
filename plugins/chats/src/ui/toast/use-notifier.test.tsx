import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { Toaster } from "sonner";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { IncomingMessage } from "@/client/live";
import type { Conversation } from "@/contract/conversations";

import { dockState } from "@/client/dock-store";
import { registerSurface } from "@/client/focus";
import { bindViewer } from "@/client/viewer";
import {
  type ApiCall,
  CHAT,
  conversation,
  createBrowser,
  PEER,
  profile,
  refusal,
  setLooking,
  START,
  stubApi,
  VIEWER,
} from "@/tests/browser";

import { useNotifier } from "./use-notifier";

const CONVERSATION = `GET conversations/${CHAT}`;
const PROFILE = "GET account/profile";
const READ = `POST conversations/${CHAT}/read`;
const SECRET = "the preview";

const unread = (
  change: Parameters<typeof conversation>[0] = {},
): Conversation =>
  conversation({
    lastMessage: {
      createdAt: START.toISOString(),
      hasFiles: false,
      id: 105,
      isDeleted: false,
      preview: SECRET,
      senderId: PEER,
      sequence: 5,
      system: null,
    },
    lastSequence: 5,
    unreadCount: 1,
    ...change,
  });

let calls: ApiCall[];
let events = 0;
const serve = (
  shown: Conversation | Response,
  preferences: Parameters<typeof profile>[0] = {},
) => {
  calls = stubApi({
    [CONVERSATION]: () => shown,
    [PROFILE]: profile(preferences),
    [READ]: { lastReadSequence: 5, unreadCount: 0 },
  });
};
const incoming = (change: Partial<IncomingMessage> = {}): IncomingMessage => {
  events += 1;

  return {
    actorId: PEER,
    conversationId: CHAT,
    eventId: `event-${events}`,
    isMention: false,
    kind: "direct",
    messageId: 105,
    sentAt: new Date().toISOString(),
    ...change,
  };
};
const wait = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
/** Toasts leave in two steps, each after a render. */
const clear = async () => {
  await wait(1000);
  await wait(1000);
};
/** A tab that hears these messages, until everything about them is decided. */
const hear = async (...messages: IncomingMessage[]) => {
  const { wrapper } = createBrowser();
  render(<Toaster />, { wrapper });
  const { result } = renderHook(() => useNotifier(VIEWER), { wrapper });
  for (const item of messages) result.current(item);
  await wait(1500);
};
const readBodies = () =>
  calls.filter(call => call.route === READ).map(call => call.body);
const toasts = () =>
  document.querySelectorAll('[data-sonner-toast][data-removed="false"]');

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  vi.stubGlobal("BroadcastChannel", undefined);
  setLooking(true);
  bindViewer(VIEWER);
  serve(unread());
});

afterEach(async () => {
  bindViewer(null);
  await clear();
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows one toast for a repeated event and says who wrote", async () => {
  const message = incoming();

  await hear(message, message);

  expect(toasts()).toHaveLength(1);
  expect(screen.getByText(SECRET)).toBeTruthy();
  expect(screen.getByText(`Member ${PEER}`)).toBeTruthy();
});

it("puts a burst of one conversation into a single toast", async () => {
  await hear(incoming(), incoming(), incoming());

  expect(toasts()).toHaveLength(1);
  expect(screen.getByText(/and 2 more/)).toBeTruthy();
});

it("shows neither the text nor the group's sender with previews off", async () => {
  serve(unread({ kind: "group", name: "Book club" }), {
    preferences: { toastPreviews: false },
  });

  await hear(incoming({ kind: "group" }));

  expect(toasts()).toHaveLength(1);
  expect(document.body.textContent).toContain("Book club");
  expect(document.body.textContent).not.toContain(SECRET);
  expect(document.body.textContent).not.toContain(`Member ${PEER}`);
});

it.each<[string, Conversation | Response, Partial<IncomingMessage>]>([
  [
    "muted",
    unread({ viewer: { notificationMode: "none" } }),
    { isMention: true },
  ],
  ["read meanwhile", unread({ unreadCount: 0 }), {}],
  ["no longer the member's", refusal(404, { code: "not_found" }), {}],
])(
  "shows nothing for a conversation that is %s",
  async (_what, shown, change) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    serve(shown);

    await hear(incoming(change));

    expect(calls.some(call => call.route === CONVERSATION)).toBe(true);
    expect(toasts()).toHaveLength(0);
  },
);

it("shows nothing while the conversation is on screen in front of the member", async () => {
  const remove = registerSurface({
    conversationId: CHAT,
    element: document.body,
    kind: "direct",
  });

  await hear(incoming());
  remove();

  expect(toasts()).toHaveLength(0);
});

it("does not replay a backlog as news", async () => {
  const old = new Date(START.getTime() - 10 * 60_000).toISOString();

  await hear(incoming(), incoming({ conversationId: 99, sentAt: old }));

  expect(calls.some(call => call.route === "GET conversations/99")).toBe(false);
});

it("confirms delivery of a private message without marking it read", async () => {
  await hear(incoming());

  expect(readBodies()).toEqual([{ deliveredSequence: 5 }]);
});

it("sends nothing back for the global chat", async () => {
  serve(unread({ kind: "global", viewer: { notificationMode: "all" } }));

  await hear(incoming({ kind: "global" }));

  expect(toasts()).toHaveLength(1);
  expect(readBodies()).toEqual([]);
});

it("marks as read only when asked to, and opens nothing for it", async () => {
  await hear(incoming());

  fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
  await clear();

  expect(readBodies()).toContainEqual({ readSequence: 5 });
  expect(dockState().windows).toEqual([]);
  expect(toasts()).toHaveLength(0);
});

it("opens the conversation only when the member replies", async () => {
  await hear(incoming());
  expect(dockState().windows).toEqual([]);

  fireEvent.click(screen.getByRole("button", { name: "Reply" }));
  expect(dockState().windows).toMatchObject([{ conversationId: CHAT }]);
});

it("takes the toast away when another account signs in", async () => {
  await hear(incoming());

  bindViewer(9);
  await clear();

  expect(document.body.textContent).not.toContain(SECRET);
});

it("alerts nobody about what arrived for the account before", async () => {
  const { wrapper } = createBrowser();
  render(<Toaster />, { wrapper });
  const { result } = renderHook(() => useNotifier(VIEWER), { wrapper });

  result.current(incoming());
  bindViewer(9);
  await wait(1500);

  expect(calls).toEqual([]);
  expect(toasts()).toHaveLength(0);
});

it.each<[NotificationPermission, boolean, number]>([
  ["granted", true, 1],
  ["granted", false, 0],
  ["denied", true, 0],
])(
  "with no tab showing, permission %s and the choice %s give %i notifications",
  async (permission, browserNotifications, count) => {
    const shown: string[] = [];
    vi.stubGlobal(
      "Notification",
      Object.assign(
        class extends EventTarget {
          constructor(title: string) {
            super();
            shown.push(title);
          }
        },
        { permission },
      ),
    );
    setLooking(false);
    serve(unread(), { preferences: { browserNotifications } });

    await hear(incoming());

    expect(shown).toHaveLength(count);
    expect(toasts()).toHaveLength(0);
  },
);
