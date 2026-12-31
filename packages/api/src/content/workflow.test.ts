import { describe, expect, it } from "vitest";

import {
  advanceWorkflow,
  resolveContentWorkflow,
  workflowActions,
} from "./workflow";

const workflow = {
  initial: "open",
  states: { open: {}, done: {} },
  assignments: true,
  transitions: {
    finish: { from: ["open"], to: "done", permission: "can_publish" },
  },
} as const;
const start = { state: "open", version: 0, assigneeId: null };

describe("staff workflows", () => {
  it("rejects unknown states and permissions before registration", () => {
    expect(() =>
      resolveContentWorkflow({ ...workflow, initial: "missing" }, true),
    ).toThrow();
    expect(() => resolveContentWorkflow(workflow, false)).toThrow();
    expect(() =>
      resolveContentWorkflow(
        {
          ...workflow,
          transitions: {
            claim: { from: ["open"], to: "done" },
          },
        },
        true,
      ),
    ).toThrow();
  });

  it("checks permissions and source state on every action", () => {
    expect(workflowActions(workflow, start, 1, false)).toEqual(["claim"]);
    const finish = { action: "finish", version: 0 };
    expect(advanceWorkflow(workflow, start, 1, false, finish)).toBe(
      "forbidden",
    );
    expect(advanceWorkflow(workflow, start, 1, true, finish)).toEqual({
      ...start,
      state: "done",
      version: 1,
    });
    expect(
      advanceWorkflow(workflow, { ...start, state: "done" }, 1, true, finish),
    ).toBe("forbidden");
  });

  it("blocks stale actions and protects someone else's assignment", () => {
    const claim = { action: "claim", version: 0 };
    const assigned = { ...start, version: 1, assigneeId: 8 };
    expect(advanceWorkflow(workflow, start, 8, false, claim)).toEqual(assigned);
    expect(advanceWorkflow(workflow, assigned, 9, true, claim)).toBe(
      "conflict",
    );
    const release = { action: "release", version: 1 };
    expect(advanceWorkflow(workflow, assigned, 9, false, release)).toBe(
      "forbidden",
    );
    expect(advanceWorkflow(workflow, assigned, 8, false, release)).toEqual({
      ...start,
      version: 2,
    });
  });
});
