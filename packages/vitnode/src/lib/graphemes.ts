const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Splits text into user-perceived characters, so emoji and accented letters stay whole. */
export const toGraphemes = (text: string) =>
  Array.from(segmenter.segment(text), ({ segment }) => segment);
