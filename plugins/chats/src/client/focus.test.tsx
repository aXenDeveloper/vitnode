import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ConversationKind } from "@/contract/values";

import { setLooking } from "@/tests/browser";

import { focusedConversation, isViewing, registerSurface } from "./focus";

const removals: (() => void)[] = [];

const element = (attributes: Record<string, string> = {}) => {
  const node = document.createElement("div");
  node.tabIndex = -1;
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }
  document.body.append(node);

  return node;
};
const show = (conversationId: number, kind: ConversationKind = "direct") => {
  const node = element();
  const remove = registerSurface({ conversationId, element: node, kind });
  removals.push(remove);

  return { node, remove };
};
const press = (node: Element) => {
  node.dispatchEvent(new Event("pointerdown", { bubbles: true }));
};

beforeEach(() => {
  setLooking(true);
});

afterEach(() => {
  for (const remove of removals.splice(0)) remove();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("counts the only private thread on screen as viewed until the window is left", () => {
  show(10);
  expect(isViewing(10, "direct")).toBe(true);

  setLooking(false);
  expect(isViewing(10, "direct")).toBe(false);
});

it("needs a sign of which one is used when several threads are on screen", () => {
  const first = show(10);
  show(11);
  expect([isViewing(10, "direct"), isViewing(11, "direct")]).toEqual([
    false,
    false,
  ]);

  press(first.node);

  expect([isViewing(10, "direct"), isViewing(11, "direct")]).toEqual([
    true,
    false,
  ]);
});

it("counts the global chat only while the member is inside it", () => {
  const panel = show(1, "global");
  expect(isViewing(1, "global")).toBe(false);

  panel.node.focus();
  expect(isViewing(1, "global")).toBe(true);

  press(element());
  expect(isViewing(1, "global")).toBe(false);
});

it("does not let an open global panel hide that a private thread is read", () => {
  show(1, "global");
  show(10);

  expect(isViewing(10, "direct")).toBe(true);
});

it("stays in the conversation while one of its menus or dialogs is used", () => {
  const thread = show(10);
  show(11);
  press(thread.node);

  press(element({ role: "menu" }));
  expect(focusedConversation()).toBe(10);

  press(element());
  expect(focusedConversation()).toBeNull();
});

it("forgets a thread that was closed or minimized", () => {
  const thread = show(10);
  press(thread.node);

  thread.remove();

  expect(focusedConversation()).toBeNull();
  expect(isViewing(10, "direct")).toBe(false);
});
