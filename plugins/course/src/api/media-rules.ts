import { MATERIAL_TYPES } from "@/media-contract";

// Never derive a response type from the file's supplied Content-Type alone.
export function matchesFileType(bytes: Uint8Array, mime: string, name: string) {
  const starts = (...signature: number[]) =>
    signature.every((byte, i) => bytes[i] === byte);
  if (
    bytes.length < 12 ||
    !name.trim() ||
    name.length > 200 ||
    /[/\\]/.test(name) ||
    [...name].some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)
  )
    return false;
  switch (mime) {
    case MATERIAL_TYPES[0]:
      return /\.pdf$/i.test(name) && starts(37, 80, 68, 70, 45);
    case MATERIAL_TYPES[1]:
      return /\.jpe?g$/i.test(name) && starts(255, 216, 255);
    case MATERIAL_TYPES[2]:
      return /\.png$/i.test(name) && starts(137, 80, 78, 71, 13, 10, 26, 10);
    case MATERIAL_TYPES[3]:
      return (
        /\.mp4$/i.test(name) &&
        new TextDecoder().decode(bytes.subarray(4, 8)) === "ftyp"
      );
    case MATERIAL_TYPES[4]:
      return (
        /\.mp3$/i.test(name) &&
        (starts(73, 68, 51) || (bytes[0] === 255 && (bytes[1] & 224) === 224))
      );
    default:
      return false;
  }
}

/** A single inclusive byte range. Reject multipart and unsatisfiable requests before reading the payload. */
export function materialRange(header: string | undefined, size: number) {
  if (header === undefined) return { start: 0, end: size - 1 };
  const match = /^bytes=(\d{0,12})-(\d{0,12})$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end ? { start, end } : null;
}
