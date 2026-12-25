import { beforeEach, expect, it } from "vitest";

import { body } from "@/tests/browser";

import {
  attachConversation,
  close,
  dockState,
  interceptOpen,
  minimize,
  minimizeAll,
  move,
  openConversation,
  openMember,
  restore,
} from "./dock-store";
import { readDraft, writeDraft } from "./drafts";
import { bindViewer } from "./viewer";

const VIEWER = 1;
const OTHER = 2;
const ids = () => dockState().windows.map(item => item.conversationId);
const keyOf = (conversationId: number) => {
  const found = dockState().windows.find(
    item => item.conversationId === conversationId,
  );
  if (!found) throw new Error(`No window of ${conversationId}.`);

  return found.key;
};

beforeEach(() => {
  bindViewer(null);
  window.sessionStorage.clear();
  bindViewer(VIEWER);
});

it("puts a new window first and brings a known one back where it was", () => {
  openConversation(10);
  openConversation(11);
  minimize(keyOf(10));

  openConversation(10);

  expect(ids()).toEqual([11, 10]);
  expect(dockState()).toMatchObject({ activeKey: keyOf(10) });
  expect(dockState().windows.every(item => !item.isMinimized)).toBe(true);
});

it("hands the use over to an open window on minimize and close", () => {
  for (const id of [10, 11, 12]) openConversation(id);
  minimize(keyOf(11));

  minimize(keyOf(12));
  expect(dockState().activeKey).toBe(keyOf(10));

  close(keyOf(10));
  expect(ids()).toEqual([12, 11]);
  expect(dockState().activeKey).toBeNull();

  restore(keyOf(11));
  expect(dockState().activeKey).toBe(keyOf(11));
});

it("asks for the focus only when a window is opened to write in", () => {
  openConversation(10, { focus: false });
  expect(dockState().focusRequest).toBe(0);

  openConversation(10);
  expect(dockState().focusRequest).toBe(1);
});

it("moves a window within the row and stops at its ends", () => {
  for (const id of [10, 11, 12]) openConversation(id);

  move(keyOf(12), 1);
  expect(ids()).toEqual([11, 12, 10]);
  move(keyOf(12), 5);
  expect(ids()).toEqual([11, 10, 12]);
});

it("drops the oldest minimized window past the limit, never an open one", () => {
  openConversation(1);
  for (let id = 2; id <= 12; id += 1) {
    openConversation(id);
    minimize(keyOf(id));
  }

  openConversation(13);

  expect(ids()).toHaveLength(12);
  expect(ids()).toContain(1);
  expect(ids()).not.toContain(2);
});

it("lets the chats pages open a conversation themselves", () => {
  const undo = interceptOpen(({ conversationId }) => conversationId !== null);

  openConversation(10);
  expect(ids()).toEqual([]);
  openMember(5);
  expect(ids()).toEqual([null]);

  undo();
  openConversation(10);
  expect(ids()).toEqual([10, null]);
});

it("keeps one window with the text written when a member gets a conversation", () => {
  openMember(5, { context: { id: "7", pluginId: "@vitnode/blog", type: "a" } });
  const draft = readDraft({ memberId: 5 });
  const { key } = dockState().windows[0];
  openConversation(10);
  expect(draft?.context?.id).toBe("7");

  attachConversation(key, 10);

  expect(dockState().windows).toEqual([
    expect.objectContaining({ conversationId: 10, key, memberId: null }),
  ]);
  expect(readDraft({ conversationId: 10 })).toMatchObject({ ...draft });
  expect(readDraft({ memberId: 5 })).toBeNull();
});

it("adds what is shared to what was already written in that conversation", () => {
  const replyTo = { id: 3, senderId: 1, sequence: 1 };
  const context = { id: "7", pluginId: "@vitnode/blog", type: "a" };
  writeDraft({ conversationId: 10 }, { body: body("written"), replyTo });
  openMember(5, { context });
  writeDraft({ memberId: 5 }, { body: body("a link"), context });

  attachConversation(dockState().windows[0].key, 10);

  expect(readDraft({ conversationId: 10 })).toEqual({
    body: {
      content: [
        ...(body("written").content ?? []),
        ...(body("a link").content ?? []),
      ],
      type: "doc",
    },
    context,
    replyTo,
  });
  expect(readDraft({ memberId: 5 })).toBeNull();
});

it("stores nothing but ids and whether a window is minimized", () => {
  openMember(5, {
    person: {
      avatarColor: "#123456",
      avatarUrl: null,
      id: 5,
      name: "Dana",
      nameCode: "dana",
      role: { color: null, prefix: null },
    },
  });
  openConversation(10);
  writeDraft(
    { conversationId: 10 },
    { body: null, replyTo: { id: 77, senderId: 1, sequence: 7 } },
  );
  openConversation(11);
  minimize(keyOf(10));

  expect({ ...window.sessionStorage }).toEqual({
    "vitnode-chats-dock:1": JSON.stringify([
      { id: 11, minimized: false },
      { id: 10, minimized: true },
    ]),
  });
});

it("restores the windows after a refresh without asking for the focus", () => {
  bindViewer(null);
  window.sessionStorage.setItem(
    `vitnode-chats-dock:${VIEWER}`,
    JSON.stringify([
      { id: 10, minimized: true },
      { id: "11", minimized: false },
      { id: 12, minimized: false },
      null,
    ]),
  );

  bindViewer(VIEWER);

  expect(ids()).toEqual([10, 12]);
  expect(dockState()).toMatchObject({
    activeKey: keyOf(12),
    focusRequest: 0,
  });
});

it.each(["not json", '{"id":1}'])("starts empty from %s", value => {
  bindViewer(null);
  window.sessionStorage.setItem(`vitnode-chats-dock:${VIEWER}`, value);

  bindViewer(VIEWER);

  expect(ids()).toEqual([]);
});

it("forgets the windows of an account that is no longer signed in", () => {
  openConversation(10);
  minimizeAll();

  bindViewer(OTHER);

  expect(ids()).toEqual([]);
  expect(window.sessionStorage.getItem(`vitnode-chats-dock:${VIEWER}`)).toBe(
    null,
  );
});
