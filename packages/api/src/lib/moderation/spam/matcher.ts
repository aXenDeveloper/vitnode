import type { FilterAction, WordFilterRule } from "./const";

import { WORD_FILTER_LIMITS } from "./const";

/**
 * The word-filter matcher. Pure and browser-safe, so the AdminCP's "Test
 * text" box runs exactly what a save runs.
 *
 * Text and patterns are normalized the same way before matching: NFKD with
 * the combining marks dropped (`é` is `e`), lowercased, zero-width
 * characters removed, and common look-alikes folded (`0`→`o`, `1`→`l`,
 * `3`→`e`, `4`/`@`→`a`, `5`/`$`→`s`, `7`→`t`), so `fr33 m0ney` hits
 * `free money`. Every normalized character remembers where it came from, so
 * a replacement edits the original text and keeps everything around it.
 */

// Soft hyphen, Mongolian vowel separator, zero-width and bidi control
// characters, word joiners and the BOM: invisible, and used to split words.
const ZERO_WIDTH = new RegExp(
  "[\\u00AD\\u180E\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2064\\uFEFF]",
  "u",
);
const MARK = /\p{M}/u;

const LOOK_ALIKES: Readonly<Record<string, string>> = {
  "0": "o",
  "1": "l",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};

interface NormalizedText {
  /** For each normalized UTF-16 unit, the original `[start, end)` it came from. */
  map: [number, number][];
  text: string;
}

const normalizeWithMap = (input: string): NormalizedText => {
  let text = "";
  const map: [number, number][] = [];
  let index = 0;
  let previousSpace = false;

  for (const char of input) {
    const start = index;
    index += char.length;
    if (ZERO_WIDTH.test(char)) continue;

    for (const part of char.normalize("NFKD").toLowerCase()) {
      if (MARK.test(part)) continue;
      const folded = LOOK_ALIKES[part] ?? part;
      if (/\s/u.test(folded)) {
        if (previousSpace) continue;
        previousSpace = true;
        text += " ";
        map.push([start, index]);
        continue;
      }
      previousSpace = false;
      text += folded;
      // One entry per UTF-16 unit, so indexes into `text` find their source.
      while (map.length < text.length) map.push([start, index]);
    }
  }

  return { map, text };
};

/** Normalizes a pattern or a text for matching. Pure. */
const normalizeFilterText = (input: string): string =>
  normalizeWithMap(input).text.trim();

/**
 * The stored form of an admin-entered pattern: normalized, wildcards kept,
 * runs of `*` collapsed. Pure.
 */
export const normalizeFilterPattern = (input: string): string =>
  input
    .split("*")
    .map(part => normalizeFilterText(part))
    .join("*")
    .replace(/\*{2,}/g, "*")
    .trim();

/** Why a pattern cannot be saved, or `null` when it can. Pure. */
export const wordFilterPatternIssue = (
  pattern: string,
): "empty" | "too_long" | "too_many_wildcards" | null => {
  const normalized = normalizeFilterPattern(pattern);
  if (normalized.replaceAll("*", "").trim() === "") return "empty";
  if (normalized.length > WORD_FILTER_LIMITS.patternMaxLength) {
    return "too_long";
  }
  if (normalized.split("*").length - 1 > WORD_FILTER_LIMITS.maxWildcards) {
    return "too_many_wildcards";
  }

  return null;
};

/** One compiled filter. */
export interface CompiledWordFilter {
  /** The pattern ends with `*`: a match runs to the end of the word. */
  openEnd: boolean;
  /** The pattern starts with `*`: a match begins at the start of the word. */
  openStart: boolean;
  /** The literal text between the wildcards, never empty. */
  parts: string[];
  rule: WordFilterRule;
}

/**
 * Compiles the enabled filters once; pass the result to every match. Patterns
 * are literal text with `*` wildcards - never a regular expression - and
 * {@link findWordFilterHits} reads a text a fixed number of times per filter,
 * so no pattern or text can hang a save. Pure.
 */
export const compileWordFilters = (
  rules: readonly WordFilterRule[],
): CompiledWordFilter[] =>
  rules
    .filter(
      rule => rule.enabled && wordFilterPatternIssue(rule.pattern) === null,
    )
    .map(rule => {
      const pattern = normalizeFilterPattern(rule.pattern);

      return {
        openEnd: pattern.endsWith("*"),
        openStart: pattern.startsWith("*"),
        parts: pattern.split("*").filter(part => part !== ""),
        rule,
      };
    });

const WORD_RUN = /[\p{L}\p{N}]+/gu;

/**
 * For each index of a text, where the run of letters and digits around it
 * starts and ends; the index itself when no run reaches it from that side.
 */
interface WordRuns {
  ends: Int32Array;
  starts: Int32Array;
}

const wordRunsOf = (text: string): WordRuns => {
  const ends = Int32Array.from({ length: text.length + 1 }, (_, i) => i);
  const starts = ends.slice();
  for (const run of text.matchAll(WORD_RUN)) {
    const end = run.index + run[0].length;
    ends.fill(end, run.index, end);
    starts.fill(run.index, run.index, end + 1);
  }

  return { ends, starts };
};

/** Every index `part` occurs at, overlapping ones included, in order. */
const occurrencesOf = (text: string, part: string): number[] => {
  const found: number[] = [];
  for (
    let index = text.indexOf(part);
    index !== -1;
    index = text.indexOf(part, index + 1)
  ) {
    found.push(index);
  }

  return found;
};

/**
 * The `[start, end)` of every match of one filter in a normalized text, left
 * to right without overlaps. A wildcard takes as much of the word as still
 * lets the rest match. Each part is found once and the lists are joined from
 * the last part back, so the time grows with the text, not with its square.
 */
const matchWordFilter = (
  text: string,
  { openEnd, openStart, parts, rule }: CompiledWordFilter,
  runs: () => WordRuns,
): [number, number][] => {
  const matches: [number, number][] = [];
  const wholeWord = rule.match === "word";

  if (parts.length === 1 && !wholeWord && !openStart && !openEnd) {
    const [part] = parts;
    for (
      let index = text.indexOf(part);
      index !== -1;
      index = text.indexOf(part, index + part.length)
    ) {
      matches.push([index, index + part.length]);
    }

    return matches;
  }

  if (parts.some(part => !text.includes(part))) return matches;
  const { ends, starts } = runs();

  // Where the parts from here on can start, and where each such match ends.
  let candidates: number[] = [];
  let candidateEnds: number[] = [];
  for (let index = parts.length - 1; index >= 0; index--) {
    const part = parts[index];
    const isLast = index === parts.length - 1;
    const nextCandidates: number[] = [];
    const nextEnds: number[] = [];
    let next = -1;
    for (const start of occurrencesOf(text, part)) {
      const partEnd = start + part.length;
      const reach = ends[partEnd];
      if (isLast) {
        if (wholeWord && !openEnd && reach !== partEnd) continue;
        nextCandidates.push(start);
        nextEnds.push(openEnd ? reach : partEnd);
        continue;
      }
      // The last place in this word the rest can start from.
      while (next + 1 < candidates.length && candidates[next + 1] <= reach) {
        next++;
      }
      if (next === -1 || candidates[next] < partEnd) continue;
      nextCandidates.push(start);
      nextEnds.push(candidateEnds[next]);
    }
    if (nextCandidates.length === 0) return matches;
    candidates = nextCandidates;
    candidateEnds = nextEnds;
  }

  let cursor = 0;
  for (let index = 0; index < candidates.length; index++) {
    const candidate = candidates[index];
    if (candidate < cursor) continue;
    const wordStart = starts[candidate];
    if (!openStart) {
      if (wholeWord && wordStart !== candidate) continue;
      cursor = candidateEnds[index];
      matches.push([candidate, cursor]);
      continue;
    }
    if (wholeWord && wordStart < cursor) continue;
    const start = Math.max(wordStart, cursor);
    // The leading wildcard is greedy too: take the last candidate in the word.
    while (
      index + 1 < candidates.length &&
      candidates[index + 1] <= ends[candidate]
    ) {
      index++;
    }
    cursor = candidateEnds[index];
    matches.push([start, cursor]);
  }

  return matches;
};

/** One match of one filter in a text. */
export interface WordFilterHit {
  action: FilterAction;
  /** `[start, end)` in the original text. */
  end: number;
  filterId: number;
  /** The text as written, e.g. `F0LLOWERS`. */
  matched: string;
  /** The filter's pattern, e.g. `buy followers`. */
  pattern: string;
  start: number;
}

/** Every match in a text, in order of position. Pure. */
export const findWordFilterHits = (
  text: string,
  filters: readonly CompiledWordFilter[],
): WordFilterHit[] => {
  if (filters.length === 0 || text === "") return [];
  const normalized = normalizeWithMap(text);
  const hits: WordFilterHit[] = [];
  let cachedRuns: undefined | WordRuns;
  const runs = () => (cachedRuns ??= wordRunsOf(normalized.text));

  for (const filter of filters) {
    const { rule } = filter;
    for (const [start, end] of matchWordFilter(normalized.text, filter, runs)) {
      const first = normalized.map[start];
      const last = normalized.map[end - 1];
      if (!first || !last) continue;
      hits.push({
        action: rule.action,
        end: last[1],
        filterId: rule.id,
        matched: text.slice(first[0], last[1]),
        pattern: rule.pattern,
        start: first[0],
      });
    }
  }

  return hits.sort((a, b) => a.start - b.start || b.end - a.end);
};

const maskOf = (hit: WordFilterHit, rule: undefined | WordFilterRule) =>
  rule?.replacement ?? "*".repeat([...hit.matched].length);

/**
 * The text with every `replace` hit swapped for its replacement. Overlapping
 * hits keep the first. Pure.
 */
const replaceWordFilterHits = (
  text: string,
  hits: readonly WordFilterHit[],
  filters: readonly CompiledWordFilter[],
): string => {
  const rules = new Map(filters.map(({ rule }) => [rule.id, rule]));
  let result = "";
  let cursor = 0;
  for (const hit of hits) {
    if (hit.action !== "replace" || hit.start < cursor) continue;
    result +=
      text.slice(cursor, hit.start) + maskOf(hit, rules.get(hit.filterId));
    cursor = hit.end;
  }

  return result + text.slice(cursor);
};

/** What filtering one value did. */
export interface WordFilterResult<T> {
  hits: WordFilterHit[];
  value: T;
}

/** Filters plain text: finds every hit and applies the replacements. Pure. */
export const filterPlainText = (
  text: string,
  filters: readonly CompiledWordFilter[],
): WordFilterResult<string> => {
  const hits = findWordFilterHits(text, filters);

  return { hits, value: replaceWordFilterHits(text, hits, filters) };
};

interface TextNodeLike {
  [key: string]: unknown;
  content?: unknown;
  text?: unknown;
  type?: unknown;
}

const isNode = (value: unknown): value is TextNodeLike =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const RICH_TEXT_MAX_DEPTH = 64;

/**
 * Filters a TipTap/ProseMirror document. The text nodes of one block are
 * matched together, so a word split by formatting (`fr**ee**`) still counts,
 * and replacements edit the text nodes in place: marks, links and every other
 * node stay as they were. Returns a new document; the input is not changed.
 * Pure.
 */
export const filterRichText = <T>(
  doc: T,
  filters: readonly CompiledWordFilter[],
): WordFilterResult<T> => {
  const hits: WordFilterHit[] = [];
  if (filters.length === 0) return { hits, value: doc };
  const rules = new Map(filters.map(({ rule }) => [rule.id, rule]));

  const walk = (node: unknown, depth: number): unknown => {
    if (!isNode(node) || depth > RICH_TEXT_MAX_DEPTH) return node;
    if (!Array.isArray(node.content)) return node;

    const children = node.content.map(child => walk(child, depth + 1));

    // One string per block; any other inline node is a boundary.
    let joined = "";
    const spans = new Map<unknown, { end: number; start: number }>();
    for (const child of children) {
      if (
        isNode(child) &&
        child.type === "text" &&
        typeof child.text === "string"
      ) {
        spans.set(child, {
          end: joined.length + child.text.length,
          start: joined.length,
        });
        joined += child.text;
      } else {
        joined += "\n";
      }
    }
    if (spans.size === 0) return { ...node, content: children };

    const found = findWordFilterHits(joined, filters);
    for (const hit of found) hits.push(hit);
    const replacing = found.filter(hit => hit.action === "replace");
    if (replacing.length === 0) return { ...node, content: children };

    let cursor = 0;
    const applied = replacing.filter(hit => {
      if (hit.start < cursor) return false;
      cursor = hit.end;

      return true;
    });

    // Children and hits are both in order, so passed hits are never read again.
    let passed = 0;

    return {
      ...node,
      content: children
        .map(child => {
          const span = spans.get(child);
          if (!span || !isNode(child) || typeof child.text !== "string") {
            return child;
          }
          let text = "";
          let position = span.start;
          while (passed < applied.length && applied[passed].end <= span.start) {
            passed++;
          }
          for (let index = passed; index < applied.length; index++) {
            const hit = applied[index];
            if (hit.start >= span.end) break;
            const from = Math.max(hit.start, span.start);
            text += joined.slice(position, from);
            // The replacement goes into the node the match starts in.
            if (hit.start >= span.start)
              text += maskOf(hit, rules.get(hit.filterId));
            position = Math.min(hit.end, span.end);
          }
          text += joined.slice(position, span.end);

          return text === "" ? null : { ...child, text };
        })
        .filter(child => child !== null),
    };
  };

  return { hits, value: walk(doc, 0) as T };
};
