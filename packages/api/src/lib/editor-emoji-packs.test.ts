import { expect, it } from "vitest";

import { zodEditorEmojiPacks } from "./site-settings";

const pack = (src: string) => ({
  label: "Brew",
  emojis: [{ name: "brew", src }],
});

it("validates the public emoji catalog across packs", () => {
  expect(zodEditorEmojiPacks.safeParse([pack("/brew.webp")]).success).toBe(
    true,
  );
  for (const url of [
    "//other.site",
    "/\\bad",
    "javascript:void(0)",
    "http://example.org",
  ]) {
    expect(zodEditorEmojiPacks.safeParse([pack(url)]).success).toBe(false);
  }
  expect(zodEditorEmojiPacks.safeParse([pack("/a"), pack("/b")]).success).toBe(
    false,
  );
});
