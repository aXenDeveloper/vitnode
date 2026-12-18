let segmenter: Intl.Segmenter | undefined;

/** Splits text into user-perceived characters, so emoji and accented letters stay whole. */
export const toGraphemes = (text: string) => {
  // Printable ASCII is one grapheme per code unit. Leave CRLF pairs to ICU.
  if (/^[ -~]*$/.test(text)) return text.split("");

  segmenter ??= new Intl.Segmenter(undefined, { granularity: "grapheme" });
  return Array.from(segmenter.segment(text), ({ segment }) => segment);
};
