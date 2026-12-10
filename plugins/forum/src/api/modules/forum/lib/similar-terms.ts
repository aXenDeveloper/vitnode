/** Lower case in one Unicode form, so an `é` typed either way compares equal. */
export const normalizeSimilarText = (text: string): string =>
  text.normalize("NFC").toLowerCase();

/** Most words of a title that one similar-topics search uses. */
const MAX_TERMS = 8;

// Words that say nothing about the subject. English only for now; in other
// languages every word of three or more letters takes part.
const STOPWORDS = new Set(
  (
    "a about after also an and any are as at be been before but by can do does " +
    "even for from get got has have help how i if in into is it its just like " +
    "me more most my need new no not of on one only or our out please really " +
    "same since so some still than thanks that the their them then there these " +
    "they this to too two very want was we what when where which who why will " +
    "with you your"
  ).split(" "),
);

/**
 * The words of a draft title worth searching for: lower-cased, punctuation
 * stripped, three or more letters, no stopwords, each once, in order, at most
 * {@link MAX_TERMS}. Accents stay, because the search index keeps them: `café`
 * must be searched as `café`, not `cafe`. Compare titles against these terms
 * through {@link normalizeSimilarText}.
 */
export const similarTopicTerms = (title: string): string[] =>
  [
    ...new Set(
      normalizeSimilarText(title)
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/u)
        .filter(word => word.length >= 3 && !STOPWORDS.has(word)),
    ),
  ].slice(0, MAX_TERMS);
