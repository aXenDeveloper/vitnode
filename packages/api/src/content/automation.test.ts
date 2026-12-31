import { describe, expect, it } from "vitest";

import { automationDue, automationTimer } from "./automation";

describe("content automation", () => {
  it("only idle rules restart after shared edits", () => {
    expect(automationTimer("publish", "update", "published")).toBe("keep");
    expect(automationTimer("idle", "update", "published")).toBe("restart");
    expect(automationTimer("idle", "restore", "published")).toBe("restart");
    expect(automationTimer("idle", "hide", "published")).toBe("keep");
  });

  it.each(["publish", "idle"] as const)(
    "tracks %s rules across publication changes",
    trigger => {
      expect(automationTimer(trigger, "publish", "published")).toBe("restart");
      expect(automationTimer(trigger, "unpublish", "draft")).toBe("cancel");
      expect(automationTimer(trigger, "update", "draft")).toBe("cancel");
      expect(automationTimer(trigger, "delete", "published")).toBe("remove");
    },
  );

  it("rejects replaced, early, consumed and ownerless jobs", () => {
    const dueAt = new Date("2026-11-12T10:00:00Z");
    const rule = { dueAt, generation: "current", ownerId: 7 };
    expect(automationDue(rule, "current", dueAt)).toBe(true);
    expect(automationDue(rule, "old", dueAt)).toBe(false);
    expect(automationDue(rule, "current", new Date(dueAt.getTime() - 1))).toBe(
      false,
    );
    expect(automationDue({ ...rule, dueAt: null }, "current", dueAt)).toBe(
      false,
    );
    expect(automationDue({ ...rule, ownerId: null }, "current", dueAt)).toBe(
      false,
    );
  });
});
