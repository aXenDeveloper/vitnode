import { CodeBlockSurface } from "@vitnode/core/components/ui/code-block";
import { cn } from "cn";
import React from "react";

type DocsCodeBlockProps = React.ComponentProps<"pre"> & {
  allowCopy?: "false" | "true" | boolean;
  "data-line-numbers"?: boolean;
  "data-line-numbers-start"?: number;
};

// Keep the compiler's highlighted markup intact. Read it only on copy so the
// raw source does not have to ship alongside every compiled snippet.
const copySource = (pre: HTMLPreElement) => {
  if (!pre.querySelector(".nd-copy-ignore")) return pre.textContent;
  const clone = pre.cloneNode(true) as HTMLPreElement;
  for (const ignored of clone.querySelectorAll(".nd-copy-ignore")) {
    ignored.replaceWith("\n");
  }
  return clone.textContent;
};

export const DocsCodeBlock = ({
  allowCopy,
  children,
  className,
  "data-line-numbers": numbered,
  "data-line-numbers-start": start,
  style,
  title,
}: DocsCodeBlockProps) => {
  const language = React.isValidElement<{ className?: string }>(children)
    ? children.props.className?.match(/(?:^|\s)language-(\S+)/)?.[1]
    : undefined;

  return (
    <CodeBlockSurface
      className={cn("shiki not-prose my-4", className)}
      code={copySource}
      copyable={allowCopy !== false && allowCopy !== "false"}
      data-line-numbers={numbered}
      filename={title}
      language={language}
      maxHeight={600}
      preClassName="fd-scroll-container py-3 [&>code]:flex [&>code]:w-max [&>code]:min-w-full [&>code]:flex-col"
      style={
        numbered ? { ...style, counterSet: `line ${(start ?? 1) - 1}` } : style
      }
    >
      {children}
    </CodeBlockSurface>
  );
};
