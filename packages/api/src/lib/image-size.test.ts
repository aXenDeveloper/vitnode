import { describe, expect, it } from "vitest";

import { ascii, pngHeader } from "@/tests/images";

import { isPng, readImageSize } from "./image-size";

const gif = new Uint8Array([...ascii("GIF89a"), 0x40, 0x01, 0xf0, 0x00]);

const jpeg = new Uint8Array([
  0xff,
  0xd8,
  // APP0, 16 bytes
  0xff,
  0xe0,
  0x00,
  0x10,
  ...Array.from({ length: 14 }, () => 0),
  // SOF0: length, precision, height 480, width 640
  0xff,
  0xc0,
  0x00,
  0x11,
  0x08,
  0x01,
  0xe0,
  0x02,
  0x80,
  0x03,
  0,
  0,
  0,
  0,
  0,
  0,
]);

const webpVp8x = new Uint8Array([
  ...ascii("RIFF"),
  0,
  0,
  0,
  0,
  ...ascii("WEBP"),
  ...ascii("VP8X"),
  10,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  // width - 1 = 1199, height - 1 = 629 (24-bit little endian)
  0xaf,
  0x04,
  0x00,
  0x75,
  0x02,
  0x00,
]);

describe("readImageSize", () => {
  it.each([
    ["PNG", pngHeader(512, 512), { height: 512, width: 512 }],
    ["GIF", gif, { height: 240, width: 320 }],
    ["JPEG", jpeg, { height: 480, width: 640 }],
    ["WebP (VP8X)", webpVp8x, { height: 630, width: 1200 }],
  ])("reads a %s header", (_, bytes, size) => {
    expect(readImageSize(bytes)).toEqual(size);
  });

  it("answers null for another format or a truncated header", () => {
    expect(readImageSize(new Uint8Array(ascii("<svg/>")))).toBeNull();
    expect(readImageSize(pngHeader(1, 1).slice(0, 12))).toBeNull();
  });

  it("recognises a PNG only by its signature and IHDR", () => {
    expect(isPng(pngHeader(1, 1))).toBe(true);
    expect(isPng(gif)).toBe(false);
  });
});
