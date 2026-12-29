/** Unpadded base64url, the encoding of every key and token in web push. */
export const toBase64Url = (bytes: Uint8Array): string =>
  Buffer.from(bytes).toString("base64url");

/** Decodes base64url, padded or not. Characters outside the alphabet are dropped. */
export const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(Buffer.from(value, "base64url"));

export const concatBytes = (
  ...parts: Uint8Array[]
): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(
    parts.reduce((total, part) => total + part.byteLength, 0),
  );
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }

  return out;
};

export const utf8 = (value: string): Uint8Array<ArrayBuffer> =>
  new TextEncoder().encode(value);
