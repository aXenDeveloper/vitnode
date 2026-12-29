import { describe, expect, it } from "vitest";

import { mediaDefaults } from "@/lib/media-settings";

import {
  descendants,
  mayChange,
  mediaBody,
  mediaName,
  validateTree,
} from "./rules";

const policy = {
  ...mediaDefaults,
  maxTotalBytes: null,
  maxSubmissionBytes: null,
  kinds: [],
  usage: false,
  versions: false,
  transfer: false,
};

describe("media library actions", () => {
  it("keeps ordinary attachments separate from direct uploads and directory imports", () => {
    const folder = { action: "createFolder", name: "album" } as const;
    expect(mayChange(policy, folder)).toBe(false);
    expect(mayChange({ ...policy, folders: true }, folder)).toBe(true);
    expect(
      mayChange({ ...policy, folders: true }, { ...folder, directory: true }),
    ).toBe(false);
    expect(
      mayChange(
        { ...policy, duplicate: true },
        { action: "duplicate", id: 12 },
      ),
    ).toBe(false);
    expect(mayChange(policy, { action: "trash", ids: [12] })).toBe(true);
    expect(mayChange(policy, { action: "purge", ids: [12] })).toBe(false);
    expect(mayChange(policy, { action: "transfer", id: 1, userId: 2 })).toBe(
      false,
    );
  });
  it.each([".", "..", "  ", "a/b", "a\\b", "a\0b"])(
    "rejects ambiguous component %j",
    value => {
      expect(mediaName.safeParse(value).success).toBe(false);
    },
  );
  it("refuses duplicate IDs and unbounded selections", () => {
    for (const ids of [
      [1, 1],
      Array.from({ length: 101 }, (_, index) => index + 1),
    ])
      expect(mediaBody.safeParse({ action: "trash", ids }).success).toBe(false);
  });
  it("validates the entire moved subtree, including deep children and cycles", () => {
    const tree = [null, 1, 2, null].map((parentId, i) => ({
      parentId,
      userId: 1,
      id: i + 1,
      trashedAt: null,
    }));
    expect(descendants(tree, [1, 2])).toEqual([1, 2, 3]);
    expect(() => validateTree(tree, [1], 3, 6)).toThrow();
    expect(() => validateTree(tree, [1], 4, 3)).toThrow();
    expect(() => validateTree(tree, [1], 4, 4)).not.toThrow();
    expect(() => validateTree(tree, [1], 10, 10)).toThrow();
  });
});
