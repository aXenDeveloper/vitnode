import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/api/content/rich-text";

import {
  applyAutoTranslateSegments,
  type AutoTranslateSegment,
  AutoTranslateSegmentsError,
  type AutoTranslateSource,
  autoTranslateSource,
  classifyTranslatableText,
} from "@vitnode/api/content/auto-translate";
import {
  detectLanguage,
  primaryLocale,
} from "@vitnode/api/lib/content-translation/detect";

const URL_START = /(?:https?:\/\/|www\.)/iu;
// Control and text-direction characters a model has no reason to add.
const INVISIBLE =
  // oxlint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/gu;

/**
 * The document without what is inside quotes: that may be someone else's text,
 * even of a member the reader blocked. Every other node keeps its place, so
 * segments found here fit the original.
 */
const withoutQuotes = (node: RichTextNode): RichTextNode => {
  if (node.type === "blockquote") return { type: node.type };

  return Array.isArray(node.content)
    ? { ...node, content: node.content.map(withoutQuotes) }
    : node;
};

export type TranslationPlan =
  | {
      isSkipped: false;
      source: AutoTranslateSource;
      sourceLocale: null | string;
    }
  | { isSkipped: true; sourceLocale: null | string };

/**
 * What of a message needs translating, decided without AI. Skipped: nothing but
 * links, mentions, emoji, numbers or code; "OK" and the like; text already in
 * the target language. Unless the reader asked by hand (`force`), also single
 * words, text in an unclear language and languages they chose to ignore.
 */
export const planTranslation = (
  body: RichTextDocument,
  {
    force,
    ignored,
    targetLocale,
  }: { force: boolean; ignored: readonly string[]; targetLocale: string },
): TranslationPlan => {
  const source = autoTranslateSource(withoutQuotes(body));
  const textClass = classifyTranslatableText(source.plain);
  // Typed placeholders could not be told from ours.
  if (textClass.kind === "hard_skip" || source.plain.includes("⟦")) {
    return { isSkipped: true, sourceLocale: null };
  }
  const { confident, locale } = detectLanguage(source.plain);
  const sourceLocale = confident ? locale : null;
  const isTarget =
    sourceLocale !== null &&
    primaryLocale(sourceLocale) === primaryLocale(targetLocale);
  const isUnwanted =
    !force &&
    (textClass.kind === "soft_skip" ||
      sourceLocale === null ||
      ignored.some(
        item => primaryLocale(item) === primaryLocale(sourceLocale),
      ));

  return isTarget || isUnwanted
    ? { isSkipped: true, sourceLocale }
    : { isSkipped: false, source, sourceLocale };
};

export const charactersOf = (source: AutoTranslateSource): number =>
  source.blocks
    .flatMap(block => block.segments)
    .reduce((total, segment) => total + segment.text.length, 0);

/**
 * The message with its translated text, or `null` when the answer does not fit:
 * a segment or placeholder is missing, repeated or made up, a link appeared, or
 * the text is far longer than what was sent. Marks, links, code, mentions,
 * spoilers and emoji stay as they were.
 */
export const rebuildTranslation = (
  body: RichTextDocument,
  source: AutoTranslateSource,
  segments: readonly AutoTranslateSegment[],
): null | RichTextDocument => {
  const originals = new Map(
    source.blocks
      .flatMap(block => block.segments)
      .map(segment => [segment.id, segment.text]),
  );
  const clean = segments.map(segment => ({
    id: segment.id,
    text: segment.text.replace(INVISIBLE, ""),
  }));
  const isSound = clean.every(({ id, text }) => {
    const original = originals.get(id);

    return (
      original !== undefined &&
      !URL_START.test(text) &&
      text.length <= original.length * 4 + 200
    );
  });
  if (!isSound) return null;
  try {
    return applyAutoTranslateSegments(body, source, clean) as RichTextDocument;
  } catch (error) {
    if (error instanceof AutoTranslateSegmentsError) return null;
    throw error;
  }
};
