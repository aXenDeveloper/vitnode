import React from "react";

import { DocsCodeBlock } from "@/docs/code-block";

/** A prop value in generated code. `false`, `null` and `undefined` drop the prop. */
export type JsxValue =
  | boolean
  | null
  | number
  | string
  | undefined
  | { expression: string };

/** One JSX element of a playground's generated code. */
export interface JsxNode {
  children?: (false | JsxNode | null | string | undefined)[];
  name: string;
  props?: Record<string, JsxValue>;
}

/** A decorative duotone Phosphor icon in generated code. */
export const iconNode = (name: string): JsxNode => ({
  name,
  props: { "aria-hidden": true, weight: "duotone" },
});

type TokenKind =
  | "attr"
  | "constant"
  | "equals"
  | "keyword"
  | "punctuation"
  | "string"
  | "tag"
  | "text";

interface Token {
  kind: TokenKind;
  text: string;
}

type Line = Token[];

// The colors Shiki's github-light / github-dark give the same tokens in static
// code blocks, so the live snippet matches the rest of the page.
const shiki = (light: string, dark: string) =>
  ({ "--shiki-light": light, "--shiki-dark": dark }) as React.CSSProperties;

const TOKEN_STYLES: Record<TokenKind, React.CSSProperties | undefined> = {
  attr: shiki("#6f42c1", "#b392f0"),
  constant: shiki("#005cc5", "#79b8ff"),
  keyword: shiki("#d73a49", "#f97583"),
  equals: shiki("#d73a49", "#f97583"),
  punctuation: shiki("#005cc5", "#79b8ff"),
  string: shiki("#032f62", "#9ecbff"),
  tag: shiki("#22863a", "#85e89d"),
  text: undefined,
};

const MAX_LINE = 72;

const textToken = (text: string): Token => ({ kind: "text", text });

// Enough of a JS tokenizer for the short expressions playgrounds print:
// strings, numbers, literals and a few keywords get the page's colors.
const EXPRESSION_PATTERN =
  /('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?|true|false|null|undefined)\b|\b(const|let|async|await|return|new|typeof)\b|(=>)/g;

const expressionTokens = (expression: string): Token[] => {
  const tokens: Token[] = [];
  let last = 0;
  for (const match of expression.matchAll(EXPRESSION_PATTERN)) {
    if (match.index > last)
      tokens.push(textToken(expression.slice(last, match.index)));
    const [text, string, constant] = match;
    tokens.push({
      kind: string ? "string" : constant ? "constant" : "keyword",
      text,
    });
    last = match.index + text.length;
  }
  if (last < expression.length) tokens.push(textToken(expression.slice(last)));

  return tokens;
};

/** Breaks tokens that contain line breaks (multi-line expressions) into lines. */
const splitLines = (lines: Line[]): Line[] =>
  lines.flatMap(line => {
    const result: Line[] = [[]];
    for (const token of line) {
      const parts = token.text.split("\n");
      parts.forEach((part, index) => {
        if (index > 0) result.push([]);
        if (part) result.at(-1)?.push({ kind: token.kind, text: part });
      });
    }

    return result;
  });

const propTokens = (name: string, value: JsxValue): Token[] => {
  if (value === true) return [{ kind: "attr", text: name }];
  const head: Token[] = [
    { kind: "attr", text: name },
    { kind: "equals", text: "=" },
  ];
  if (typeof value === "string")
    return [...head, { kind: "string", text: JSON.stringify(value) }];

  const expression =
    typeof value === "number"
      ? String(value)
      : (value as { expression: string }).expression;

  return [
    ...head,
    { kind: "punctuation", text: "{" },
    ...expressionTokens(expression),
    { kind: "punctuation", text: "}" },
  ];
};

// A multi-line value never fits on one line.
const lineLength = (line: Line) =>
  line.some(token => token.text.includes("\n"))
    ? Infinity
    : line.reduce((length, token) => length + token.text.length, 0);

const indent = (lines: Line[], depth: string): Line[] =>
  lines.map(line => [textToken(depth), ...line]);

const nodeLines = (node: JsxNode): Line[] => {
  const props = Object.entries(node.props ?? {}).filter(
    ([, value]) => value !== false && value !== null && value !== undefined,
  );
  const children = (node.children ?? []).filter(
    (child): child is JsxNode | string => Boolean(child),
  );
  const open: Token = { kind: "punctuation", text: "<" };
  const tag: Token = { kind: "tag", text: node.name };
  const inlineProps = props.flatMap(([name, value]) => [
    textToken(" "),
    ...propTokens(name, value),
  ]);
  const close: Token = {
    kind: "punctuation",
    text: children.length ? ">" : " />",
  };

  let openLines: Line[] = [[open, tag, ...inlineProps, close]];
  if (lineLength(openLines[0]) > MAX_LINE) {
    openLines = [
      [open, tag],
      ...props.map(([name, value]) => [
        textToken("  "),
        ...propTokens(name, value),
      ]),
      [{ kind: "punctuation", text: children.length ? ">" : "/>" }],
    ];
  }
  openLines = splitLines(openLines);
  if (!children.length) return openLines;

  const closing: Line = [
    { kind: "punctuation", text: "</" },
    tag,
    { kind: "punctuation", text: ">" },
  ];
  if (openLines.length === 1 && children.length === 1) {
    const [only] = children;
    if (typeof only === "string") {
      const inline = [...openLines[0], textToken(only), ...closing];
      if (lineLength(inline) <= MAX_LINE) return [inline];
    }
  }

  const childLines = children.flatMap(child =>
    typeof child === "string"
      ? splitLines([[textToken(child)]])
      : nodeLines(child),
  );

  return [...openLines, ...indent(childLines, "  "), closing];
};

/** Formats JSX nodes into lines of highlighted tokens. */
const formatJsx = (nodes: JsxNode | JsxNode[]): Line[] =>
  (Array.isArray(nodes) ? nodes : [nodes]).flatMap(node => nodeLines(node));

/**
 * A code block for generated JSX, highlighted like the page's static blocks
 * without loading a highlighter in the browser.
 */
export const JsxCodeBlock = ({ code }: { code: JsxNode | JsxNode[] }) => (
  <DocsCodeBlock className="my-0">
    <code className="language-tsx">
      {formatJsx(code).map((line, lineIndex) => (
        // Lines have no identity beyond their position in the snippet.
        // oxlint-disable-next-line react/no-array-index-key
        <React.Fragment key={lineIndex}>
          {/* Like Shiki's output: a newline between lines keeps them apart when copied. */}
          {lineIndex > 0 && "\n"}
          <span className="line">
            {line.map((token, tokenIndex) => (
              <span
                // oxlint-disable-next-line react/no-array-index-key
                key={tokenIndex}
                style={TOKEN_STYLES[token.kind]}
              >
                {token.text}
              </span>
            ))}
          </span>
        </React.Fragment>
      ))}
    </code>
  </DocsCodeBlock>
);
