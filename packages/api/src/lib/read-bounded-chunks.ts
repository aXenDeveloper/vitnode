/** Leaving the loop early also closes the iterator (cancelling fetch bodies). */
export const readBoundedChunks = async <T>(
  body: AsyncIterable<Uint8Array>,
  maxBytes: number,
  onOverflow: () => T,
) => {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    size += chunk.byteLength;
    if (size > maxBytes) return onOverflow();
    if (chunk.byteLength) chunks.push(chunk);
  }

  return { chunks, size };
};
