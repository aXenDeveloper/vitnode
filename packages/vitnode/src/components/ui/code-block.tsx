import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Card, CardPanel } from "./card";
import {
  CODE_TOKEN_CLASSES,
  codeLanguageLabel,
  type CodeToken,
  isCodeTooLongToStyle,
  tokenizeCode,
} from "./code-block-utils";
import { CopyButton } from "./copy-button";
import { TooltipWithContent } from "./tooltip";

/** Options for a read-only snippet. Line numbers start at 1. */
export interface CodeBlockProps {
  /** Extra classes for the figure. */
  className?: string;
  /** Source text, including any whitespace to preserve on the clipboard. */
  code: string;
  /** Show the copy action. Defaults to true. */
  copyable?: boolean;
  /** Header text that takes precedence over the language label. */
  filename?: string;
  /** One-based line numbers to emphasize. */
  highlightLines?: readonly number[];
  /** Language name or alias. Unsupported languages render as plain text. */
  language?: string;
  /** Limit the scrolling code area, in pixels or CSS units. */
  maxHeight?: React.CSSProperties["maxHeight"];
  /** Called after a successful clipboard write with the original code. */
  onCopy?: (code: string) => void;
  /**
   * Show the code as one piece of text, without colors, line numbers or
   * emphasized lines. Code over 3,000 lines or 100,000 characters always is.
   */
  plain?: boolean;
  /** Keep a numbered gutter visible during horizontal scrolling. */
  showLineNumbers?: boolean;
  /** Inline styles for the figure. */
  style?: React.CSSProperties;
  /** Wrap long lines instead of scrolling horizontally. Defaults to false. */
  wrap?: boolean;
}

// Only emit React text nodes, even for HTML in strings.
const colorLine = (line: string, tokens: readonly CodeToken[]) => {
  const parts: React.ReactNode[] = [];
  let position = 0;
  for (const { end, kind, start } of tokens) {
    parts.push(
      line.slice(position, start),
      <span className={CODE_TOKEN_CLASSES[kind]} key={start}>
        {line.slice(start, end)}
      </span>,
    );
    position = end;
  }
  parts.push(line.slice(position));
  return parts;
};

/** Copy action of a snippet header. */
export const CodeBlockCopy = ({
  code,
  onCopy,
}: {
  code: (() => string) | string;
  onCopy?: () => void;
}) => {
  const t = useTranslations("core.global");
  const [copied, setCopied] = React.useState(false);
  const label = copied ? t("copied") : t("copy_code");

  return (
    <TooltipWithContent text={label}>
      <CopyButton
        aria-label={label}
        content={code}
        copied={copied}
        onCopiedChange={next => {
          setCopied(next);
          if (next) onCopy?.();
        }}
        size="icon-sm"
        variant="ghost"
      />
    </TooltipWithContent>
  );
};

/** The row above the code, on the frame. */
export const CodeBlockHeader = ({
  className,
  ...props
}: React.ComponentProps<"figcaption">) => (
  <figcaption
    className={cn(
      "text-muted-foreground flex min-h-9 items-center justify-between gap-2 ps-3 pe-1 text-xs font-medium pointer-coarse:min-h-11",
      className,
    )}
    {...props}
  />
);

/** Shared snippet chrome for pre-highlighted markup and plain source. */
export const CodeBlockSurface = ({
  children,
  className,
  code,
  copyable = true,
  filename,
  language,
  maxHeight,
  onCopy,
  style,
  preClassName,
  ...figureProps
}: Pick<CodeBlockProps, "copyable" | "filename" | "language" | "maxHeight"> &
  Omit<React.ComponentProps<"figure">, "children" | "onCopy"> & {
    /** A highlighted code element. Render real newlines between lines. */
    children: React.ReactNode;
    /** Raw source or a reader called only when copying pre-highlighted markup. */
    code: ((pre: HTMLPreElement) => string) | string;
    /** Called after a successful copy. */
    onCopy?: () => void;
    /** Classes for the scrollable pre element. */
    preClassName?: string;
  }) => {
  const t = useTranslations("core.global");
  const title = filename ?? codeLanguageLabel(language) ?? language;
  const viewport = React.useRef<HTMLPreElement | null>(null);
  const [scrollable, setScrollable] = React.useState(false);

  const observeViewport = React.useCallback((pre: HTMLPreElement | null) => {
    viewport.current = pre;
    if (!pre) return;
    const measure = () =>
      setScrollable(
        pre.scrollWidth > pre.clientWidth ||
          pre.scrollHeight > pre.clientHeight,
      );
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(pre);
    if (pre.firstElementChild) observer.observe(pre.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <Card
      className={cn("w-full max-w-full", className)}
      render={<figure data-slot="code-block" {...figureProps} />}
      style={style}
      variant="secondary"
    >
      {(copyable || Boolean(title)) && (
        <CodeBlockHeader>
          <bdi className="truncate" title={title}>
            {title}
          </bdi>
          {copyable && (
            <CodeBlockCopy
              code={
                typeof code === "string"
                  ? code
                  : () => (viewport.current ? code(viewport.current) : "")
              }
              key={typeof code === "string" ? code : undefined}
              onCopy={onCopy}
            />
          )}
        </CodeBlockHeader>
      )}
      <CardPanel>
        <pre
          aria-label={
            scrollable ? (title ?? t("editor.code_block")) : undefined
          }
          className={cn(
            "focus-visible:outline-ring overflow-auto rounded-[inherit] bg-inherit font-mono text-sm leading-5 focus-visible:outline-2 focus-visible:-outline-offset-2",
            preClassName,
          )}
          dir="ltr"
          ref={observeViewport}
          role={scrollable ? "region" : undefined}
          style={{ maxHeight }}
          tabIndex={scrollable ? 0 : undefined}
        >
          {children}
        </pre>
      </CardPanel>
    </Card>
  );
};

// A tint over the inherited panel color. The sticky line number repeats it, as
// it has to stay opaque above the code scrolling under it.
const highlightClassName =
  "from-primary/10 to-primary/10 bg-linear-to-r inset-shadow-[2px_0_var(--primary)]";

/**
 * Displays a snippet with optional syntax colors, numbered lines and a copy
 * action. Copy preserves the original text, including its final newline.
 *
 * @example
 * <CodeBlock code="bun run dev" language="bash" />
 */
export const CodeBlock = ({
  className,
  code,
  copyable = true,
  filename,
  highlightLines,
  language,
  maxHeight,
  onCopy,
  plain = false,
  showLineNumbers = false,
  style,
  wrap = false,
}: CodeBlockProps) => {
  const isPlain = plain || isCodeTooLongToStyle([code]);
  const lines = code.replace(/(?:\r\n?|\n)$/, "").split(/\r\n?|\n/);
  const tokens = isPlain ? [] : tokenizeCode(lines, language);
  const marked = new Set(highlightLines);

  return (
    <CodeBlockSurface
      className={className}
      code={code}
      copyable={copyable}
      filename={filename}
      language={language}
      maxHeight={maxHeight}
      onCopy={() => onCopy?.(code)}
      style={style}
    >
      <code
        className={cn(
          "block min-w-full bg-inherit py-3",
          wrap ? "wrap-anywhere whitespace-pre-wrap" : "w-max whitespace-pre",
          isPlain && "px-4",
        )}
      >
        {isPlain
          ? lines.join("\n")
          : lines.map((line, index) => {
              const number = index + 1;
              const highlighted = marked.has(number);
              return (
                <span
                  className={cn(
                    "flex min-h-5 bg-inherit pr-4",
                    !showLineNumbers && "pl-4",
                    highlighted && highlightClassName,
                  )}
                  data-highlighted={highlighted || undefined}
                  // Lines have no ID and keep no state; the number is what they are.
                  // react-doctor-disable-next-line react-doctor/no-array-index-as-key
                  key={number}
                >
                  {showLineNumbers && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "text-muted-foreground sticky left-0 box-content shrink-0 bg-inherit px-3 text-right tabular-nums select-none before:content-[attr(data-line)]",
                        highlighted && highlightClassName,
                      )}
                      data-line={number}
                      style={{
                        width: `${String(lines.length).length}ch`,
                      }}
                    />
                  )}
                  <span className="min-w-0">
                    {colorLine(line, tokens[index])}
                  </span>
                </span>
              );
            })}
      </code>
    </CodeBlockSurface>
  );
};
