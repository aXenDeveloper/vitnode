import {
  CODE_GRAMMARS,
  type CodeGrammar,
  type CodeTokenKind,
} from "./code-block-languages";

const valuesByName = new Map(
  Object.entries(CODE_GRAMMARS).flatMap(([value, { aliases }]) =>
    [value, ...(aliases?.split(" ") ?? [])].map(name => [name, value] as const),
  ),
);

/** Languages the snippet colors, one entry each, for a language picker. */
export const CODE_LANGUAGES = Object.entries(CODE_GRAMMARS)
  .map(([value, { label }]) => ({ label, value }))
  .sort((a, b) => a.label.localeCompare(b.label, "en"));

/**
 * The language a name, an alias or a file extension stands for, or
 * `undefined` when its code gets no colors.
 */
export const codeLanguageValue = (name?: null | string) =>
  valuesByName.get(name?.toLowerCase() ?? "");

/** The display name of a supported language or alias, otherwise `undefined`. */
export const codeLanguageLabel = (language?: null | string) => {
  const value = codeLanguageValue(language);

  return value === undefined ? undefined : CODE_GRAMMARS[value].label;
};

/** What picking plain text stores, so it isn't detected over again. */
export const PLAIN_TEXT_LANGUAGE = "text";

export const CODE_TOKEN_CLASSES: Readonly<Record<CodeTokenKind, string>> = {
  accent: "text-[color-mix(in_oklab,var(--primary),var(--foreground)_30%)]",
  comment: "text-muted-foreground",
  removed: "text-destructive",
  string: "text-success",
  value: "text-warn",
};

const VALUE =
  /^(?:true|false|null|undefined|nil|NULL|NaN|True|False|None|\d\w*(?:\.\d\w*)?)$/;

const MAX_STYLED_LINES = 3000;
const MAX_STYLED_LENGTH = 100_000;

/**
 * Whether `codes` together are too long to split into lines and colors. Each
 * line and color is an element, so a long paste would freeze the page.
 */
export const isCodeTooLongToStyle = (codes: readonly string[]): boolean => {
  let length = 0;
  let lines = 0;
  for (const code of codes) {
    length += code.length;
    if (length > MAX_STYLED_LENGTH) return true;
    lines += code.split(/\r\n?|\n/).length;
    if (lines > MAX_STYLED_LINES) return true;
  }

  return false;
};

export interface CodeToken {
  end: number;
  kind: CodeTokenKind;
  start: number;
}

interface Scanner {
  keywords: ReadonlySet<string>;
  /** One group per pattern: the spans, the rules, then words. */
  pattern: RegExp;
}

const scanners = new WeakMap<CodeGrammar, Scanner>();

const scannerOf = (grammar: CodeGrammar): Scanner => {
  const known = scanners.get(grammar);
  if (known) return known;

  const { quotes = "\"'", rules = [], spans = [], word } = grammar;
  const strings = [...quotes].map(
    quote => `${quote}(?:[^${quote}\\\\]|\\\\.)*${quote}?`,
  );
  const sources = [
    ...spans.map(([open]) => open.replace(/[$()*+./?[\\\]^{|}]/g, "\\$&")),
    ...rules.map(([source]) => source),
    strings.join("|") || "$^",
    word === false ? "$^" : (word ?? "\\d\\w*(?:\\.\\d\\w*)?|[\\w$]+"),
  ];
  const scanner = {
    keywords: new Set(grammar.keywords?.split(" ")),
    pattern: new RegExp(
      sources.map(source => `(${source})`).join("|"),
      grammar.ignoreCase ? "gi" : "g",
    ),
  };
  scanners.set(grammar, scanner);

  return scanner;
};

/** Where the text closing a span ends, or -1 when that's on a later line. */
const endOfSpan = (line: string, close: string, from: number) => {
  let at = line.indexOf(close, from);
  while (at > 0 && line[at - 1] === "\\") at = line.indexOf(close, at + 1);

  return at < 0 ? -1 : at + close.length;
};

/**
 * The colored ranges of each line, in order. Lightweight: it knows words,
 * strings and comments, not the grammar. Unsupported languages have no ranges.
 */
export const tokenizeCode = (
  lines: readonly string[],
  language?: null | string,
): CodeToken[][] => {
  const value = codeLanguageValue(language);
  if (value === undefined) return lines.map(() => []);

  const grammar = CODE_GRAMMARS[value];
  const { rules = [], spans = [] } = grammar;
  const { keywords, pattern } = scannerOf(grammar);
  let open: (typeof spans)[number] | undefined;

  return lines.map(line => {
    const tokens: CodeToken[] = [];
    const add = (kind: CodeTokenKind, start: number, end: number): void => {
      if (end > start) tokens.push({ end, kind, start });
    };
    /** Colors the open span up to its end and returns where that is. */
    const closeSpan = (start: number, from: number) => {
      if (!open) return from;
      const end = endOfSpan(line, open[1], from);
      add(open[2], start, end < 0 ? line.length : end);
      if (end >= 0) open = undefined;

      return end < 0 ? line.length : end;
    };

    pattern.lastIndex = closeSpan(0, 0);
    for (
      let match = pattern.exec(line);
      match !== null;
      match = pattern.exec(line)
    ) {
      const token = match[0];
      const start = match.index;
      const end = start + token.length;
      if (token === "") {
        pattern.lastIndex++;
        continue;
      }

      const group = match.findIndex(
        (text, index) => index > 0 && text !== undefined,
      );
      const rule = group - 1 - spans.length;
      if (rule < 0) {
        open = spans[group - 1];
        pattern.lastIndex = closeSpan(start, end);
      } else if (rule < rules.length) add(rules[rule][1], start, end);
      else if (rule === rules.length) add("string", start, end);
      else if (VALUE.test(token)) add("value", start, end);
      else if (
        keywords.has(grammar.ignoreCase ? token.toLowerCase() : token) ||
        line[end] === "("
      )
        add("accent", start, end);
    }

    return tokens;
  });
};
