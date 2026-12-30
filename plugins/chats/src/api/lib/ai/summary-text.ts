import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/api/content/rich-text";

import { richTextMentionsOf } from "@vitnode/api/content/rich-text";

import type { SummaryContent } from "@/contract/ai";

import type { SummaryPoints } from "./actions";

const LIMITS = { bullets: 12, sources: 8, text: 600 } as const;
const SECTIONS = ["topics", "decisions", "actions", "questions"] as const;

/** Someone the summary must not name. */
const ANYONE = "a member";
const LABEL_PREFIXES = ["M", "P", "U", "Q", "Z"] as const;

/**
 * Names people `M1`, `M2`… for the model and back. The label is chosen so that
 * it never appears in the messages themselves, where it would be mistaken for a
 * person.
 */
export const createLabels = (
  texts: readonly string[],
  hidden: ReadonlySet<number>,
) => {
  const prefix =
    LABEL_PREFIXES.find(letter => {
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${letter}\\d`, "u");

      return !texts.some(text => pattern.test(text));
    }) ?? "Member";
  const labels = new Map<number, string>();
  const ids = new Map<string, number>();
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${prefix}\\d+`, "gu");

  return {
    of: (userId: number): string => {
      if (hidden.has(userId)) return ANYONE;
      const label = labels.get(userId) ?? `${prefix}${labels.size + 1}`;
      labels.set(userId, label);
      ids.set(label, userId);

      return label;
    },
    /** Labels → `⟦m<user id>⟧`, resolved to a name whenever the summary is read. */
    toTokens: (text: string): string =>
      text.replace(pattern, label => {
        const id = ids.get(label);

        return id === undefined ? label : `⟦m${id}⟧`;
      }),
  };
};

export const TOKEN_PATTERN = /⟦m(\d+)⟧/gu;

const URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"']+/giu;
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+\.[\w.-]+/gu;
/** A long run of letters and digits: a key, token or password rather than a word. */
const SECRET_PATTERN = /(?<![\w-])(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{24,}/gu;

const BLOCKS: ReadonlySet<string> = new Set([
  "blockquote",
  "codeBlock",
  "hardBreak",
  "listItem",
  "paragraph",
]);

/**
 * A message as the summary reads it: its own words, with people as labels.
 * Quotes, code, spoilers, links, addresses and anything that looks like a key
 * are replaced by a word that says so, never dropped silently.
 */
export const summaryText = (
  body: RichTextDocument,
  labelOf: (userId: number) => string,
): string => {
  const visit = (node: RichTextNode): string => {
    if (node.type === "text") {
      const marks = new Set(node.marks?.map(mark => mark.type));
      if (marks.has("spoiler")) return "[spoiler]";
      if (marks.has("code")) return "[code]";

      return (node.text ?? "")
        .replace(URL_PATTERN, "[link]")
        .replace(EMAIL_PATTERN, "[address]")
        .replace(SECRET_PATTERN, "[hidden]");
    }
    if (node.type === "blockquote") return "\n[quote]";
    if (node.type === "codeBlock") return "\n[code]";
    if (node.type === "mentionAll") return "@everyone";
    if (node.type === "mention") {
      const [mention] = richTextMentionsOf({ ...node, content: undefined });

      return `@${mention ? labelOf(mention.id) : ANYONE}`;
    }
    if (node.type === "emoji") {
      const { emoji, name } = node.attrs ?? {};

      return typeof emoji === "string"
        ? emoji
        : typeof name === "string"
          ? `:${name}:`
          : "";
    }
    const text = (node.content ?? []).map(visit).join("");

    return BLOCKS.has(node.type) ? `\n${text}` : text;
  };

  return visit(body)
    .replace(/[^\S\n]+/gu, " ")
    .replace(/ ?\n[\n ]*/gu, "\n")
    .trim();
};

/** One plain sentence: no markup, links, line breaks or hidden characters. */
const plainBullet = (text: string): string =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/gu, "$1")
    .replace(/<[^>]*>/gu, " ")
    .replace(URL_PATTERN, " ")
    .replace(/[⟦⟧<>`*]+/gu, " ")
    .replace(/[\p{Cc}\u200B\u2060\uFEFF\u202A-\u202E\u2066-\u2069]+/gu, " ")
    .replace(/\s+/gu, " ")
    .replace(/^\s*(?:[-–—•]|#+|\d+[.)])\s+/u, "")
    .trim();

export const clampText = (text: string, max: number = LIMITS.text): string => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");

  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
};

/**
 * Keeps what the messages support: ids that were not in the input are removed,
 * and a bullet left without any goes with them.
 */
export const checkPoints = (
  points: SummaryPoints,
  knownIds: ReadonlySet<number>,
): SummaryPoints => {
  const check = (section: SummaryPoints["topics"]) =>
    section
      .map(point => ({
        messageIds: [...new Set(point.messageIds)]
          .filter(id => knownIds.has(id))
          .slice(0, LIMITS.sources),
        text: clampText(plainBullet(point.text)),
      }))
      .filter(point => point.messageIds.length > 0 && point.text !== "")
      .slice(0, LIMITS.bullets);

  return {
    actions: check(points.actions),
    decisions: check(points.decisions),
    questions: check(points.questions),
    topics: check(points.topics),
  };
};

export const isEmptySummary = (points: SummaryPoints): boolean =>
  SECTIONS.every(section => points[section].length === 0);

export const idsOf = (points: SummaryPoints): number[] =>
  SECTIONS.flatMap(section => points[section]).flatMap(
    point => point.messageIds,
  );

export const mapTexts = (
  content: SummaryContent,
  change: (text: string) => string,
): SummaryContent => {
  const map = (section: SummaryContent["topics"]) =>
    section.map(point => ({ ...point, text: change(point.text) }));

  return {
    actions: map(content.actions),
    decisions: map(content.decisions),
    questions: map(content.questions),
    topics: map(content.topics),
  };
};

/**
 * Joins partial summaries without the model, for when even their bullets are
 * more than one run may read: the first bullets of every part, in order, so no
 * part of the range goes missing.
 */
export const joinPoints = (parts: readonly SummaryPoints[]): SummaryPoints => {
  const share = Math.max(1, Math.floor(LIMITS.bullets / parts.length));
  const join = (section: (typeof SECTIONS)[number]) =>
    parts.flatMap(part => part[section].slice(0, share));

  return {
    actions: join("actions"),
    decisions: join("decisions"),
    questions: join("questions"),
    topics: join("topics"),
  };
};

export const lengthOf = (points: SummaryPoints): number =>
  SECTIONS.flatMap(section => points[section]).reduce(
    (total, { text }) => total + text.length,
    0,
  );
