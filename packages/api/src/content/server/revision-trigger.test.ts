import { describe, expect, it } from "vitest";
import { z } from "zod";

import type { RevisionFacts } from "./revision-trigger";

import { onContentRevision } from "./revision-trigger";

const event: RevisionFacts = {
  changedFields: ["title"],
  contentTypeId: "news.story",
  itemId: "9876543210123456789",
  operation: "update",
  pluginId: "news",
  revisionId: 12,
  version: 5,
};

const task = {
  handler: () => undefined,
  name: "check-title",
  payload: z.object({ id: z.string(), revision: z.number() }),
  pluginId: "news",
};

const trigger = onContentRevision({
  on: ["update", "restore"],
  payload: input => ({
    id: String(input.itemId),
    revision: input.revisionId,
  }),
  task,
  when: input => input.changedFields.includes("title"),
});

describe("revision triggers", () => {
  it("preserves the queue binding and exact record ID", () => {
    const job = trigger.prepare(event);
    expect(job?.task).toBe(task);
    expect(job?.payload).toEqual({ id: event.itemId, revision: 12 });
  });

  it("checks the operation and predicate before dispatch", () => {
    expect(trigger.prepare({ ...event, operation: "publish" })).toBeNull();
    expect(trigger.prepare({ ...event, changedFields: [] })).toBeNull();
  });

  it("refuses a cross-plugin binding", () => {
    expect(() => trigger.prepare({ ...event, pluginId: "other" })).toThrow();
  });
});
