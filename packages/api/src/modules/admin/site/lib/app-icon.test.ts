import { describe, expect, it } from "vitest";

import { pngHeader } from "@/tests/images";

import { AppIconRejected, assertAppIconBytes } from "./app-icon";

describe("assertAppIconBytes", () => {
  it("accepts a PNG of the exact size", () => {
    expect(() => {
      assertAppIconBytes(pngHeader(192, 192), 192);
    }).not.toThrow();
  });

  it.each([
    ["the wrong size", pngHeader(256, 256), 192],
    ["a non-square image", pngHeader(512, 511), 512],
    ["another format", new TextEncoder().encode("GIF89aÀ\u0000À\u0000"), 192],
    ["an empty file", new Uint8Array(), 512],
    [
      "a file over the byte limit",
      new Uint8Array([...pngHeader(192, 192), ...new Uint8Array(512 * 1024)]),
      192,
    ],
  ] as const)("refuses %s", (_, bytes, size) => {
    expect(() => {
      assertAppIconBytes(bytes, size);
    }).toThrow(AppIconRejected);
  });
});
