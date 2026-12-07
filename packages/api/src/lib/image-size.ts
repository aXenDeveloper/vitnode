/**
 * Pixel size from an image's header bytes, without decoding it: PNG, GIF,
 * JPEG and WebP. Pure JavaScript, so it runs on Node and Cloudflare Workers
 * alike, where `sharp` is not available. Browser-safe.
 */

export interface ImageSize {
  height: number;
  width: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

const u16be = (bytes: Uint8Array, offset: number) =>
  ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);

const u16le = (bytes: Uint8Array, offset: number) =>
  (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);

const u24le = (bytes: Uint8Array, offset: number) =>
  u16le(bytes, offset) | ((bytes[offset + 2] ?? 0) << 16);

const u32be = (bytes: Uint8Array, offset: number) =>
  (bytes[offset] ?? 0) * 0x1000000 +
  (((bytes[offset + 1] ?? 0) << 16) |
    ((bytes[offset + 2] ?? 0) << 8) |
    (bytes[offset + 3] ?? 0));

const ascii = (bytes: Uint8Array, offset: number, length: number) =>
  String.fromCharCode(...bytes.subarray(offset, offset + length));

/** Whether `bytes` start with the PNG signature and a well-formed `IHDR`. */
export const isPng = (bytes: Uint8Array): boolean =>
  bytes.length >= 24 &&
  startsWith(bytes, PNG_SIGNATURE) &&
  ascii(bytes, 12, 4) === "IHDR";

const pngSize = (bytes: Uint8Array): ImageSize | null =>
  isPng(bytes) ? { height: u32be(bytes, 20), width: u32be(bytes, 16) } : null;

const gifSize = (bytes: Uint8Array): ImageSize | null => {
  const header = ascii(bytes, 0, 6);
  if ((header !== "GIF87a" && header !== "GIF89a") || bytes.length < 10) {
    return null;
  }

  return { height: u16le(bytes, 8), width: u16le(bytes, 6) };
};

const jpegSize = (bytes: Uint8Array): ImageSize | null => {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] ?? 0;
    // SOF0-SOF15, except DHT (C4), JPG (C8) and DAC (CC).
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return {
        height: u16be(bytes, offset + 5),
        width: u16be(bytes, offset + 7),
      };
    }
    offset += 2 + u16be(bytes, offset + 2);
  }

  return null;
};

const webpSize = (bytes: Uint8Array): ImageSize | null => {
  if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") {
    return null;
  }
  const chunk = ascii(bytes, 12, 4);
  if (chunk === "VP8X" && bytes.length >= 30) {
    return { height: u24le(bytes, 27) + 1, width: u24le(bytes, 24) + 1 };
  }
  if (chunk === "VP8 " && bytes.length >= 30) {
    return {
      height: u16le(bytes, 28) & 0x3fff,
      width: u16le(bytes, 26) & 0x3fff,
    };
  }
  if (chunk === "VP8L" && bytes.length >= 25) {
    const b0 = bytes[21] ?? 0;
    const b1 = bytes[22] ?? 0;
    const b2 = bytes[23] ?? 0;
    const b3 = bytes[24] ?? 0;

    return {
      height: 1 + (((b3 & 0xf) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      width: 1 + (((b1 & 0x3f) << 8) | b0),
    };
  }

  return null;
};

/** The image's pixel size, or `null` for another format or a truncated header. */
export const readImageSize = (bytes: Uint8Array): ImageSize | null =>
  pngSize(bytes) ?? gifSize(bytes) ?? jpegSize(bytes) ?? webpSize(bytes);
