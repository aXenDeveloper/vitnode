import { describe, expect, it } from "vitest";

import {
  normalizeAdminContentTrashContainer,
  normalizeAdminContentTrashTypes,
  normalizeAdminContentTrashWindow,
} from "@/views/admin/table/contracts";

import { summarizeContentTrashResults } from "./trash-mutations";

describe("the Recycle Bin URL filters", () => {
  it.each([
    ["forum.topic,blog.post", "blog.post,forum.topic"],
    [["forum.topic", "forum.topic"], "forum.topic"],
    ["forum.topic,../etc,DROP TABLE", "forum.topic"],
    ["", undefined],
  ])("keeps only well-formed content type ids from %j", (input, expected) => {
    expect(normalizeAdminContentTrashTypes(input)).toBe(expected);
  });

  it.each([
    ["7d", "7d"],
    ["1y", undefined],
    [["24h", "30d"], "24h"],
  ])("reads the window %j", (input, expected) => {
    expect(normalizeAdminContentTrashWindow(input)).toBe(expected);
  });

  it.each([
    ["12", "12"],
    ["0", undefined],
    ["-3", undefined],
    ["4abc", undefined],
  ])("reads the container %j", (input, expected) => {
    expect(normalizeAdminContentTrashContainer(input)).toBe(expected);
  });
});

describe("summarizeContentTrashResults", () => {
  it("counts what went through and groups refusals by code", () => {
    expect(
      summarizeContentTrashResults([
        { code: null, id: 1, ok: true },
        { code: "CONTENT_TRASH_PARENT_TRASHED", id: 2, ok: false },
        { code: "CONTENT_TRASH_PARENT_TRASHED", id: 3, ok: false },
        { code: "CONTENT_TRASH_NOT_FOUND", id: 4, ok: false },
      ]),
    ).toEqual({
      done: 1,
      refused: new Map([
        ["CONTENT_TRASH_NOT_FOUND", 1],
        ["CONTENT_TRASH_PARENT_TRASHED", 2],
      ]),
    });
  });
});
