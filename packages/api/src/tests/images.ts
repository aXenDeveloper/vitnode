/** Image header bytes for tests that read sizes without decoding. */

const u32 = (value: number) => [
  (value >>> 24) & 0xff,
  (value >>> 16) & 0xff,
  (value >>> 8) & 0xff,
  value & 0xff,
];
export const ascii = (text: string) =>
  [...text].map(char => char.charCodeAt(0));

/** The first bytes of a PNG of the given size: signature and `IHDR`. */
export const pngHeader = (width: number, height: number): Uint8Array =>
  new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...u32(13),
    ...ascii("IHDR"),
    ...u32(width),
    ...u32(height),
    8,
    6,
    0,
    0,
    0,
  ]);
