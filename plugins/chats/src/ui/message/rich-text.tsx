import type {
  RichTextDocument,
  RichTextMark,
  RichTextNode,
} from "@vitnode/api/content/rich-text/document";

import {
  sanitizeRichTextCodeLanguage,
  sanitizeRichTextHref,
} from "@vitnode/api/content/rich-text/elements";
import { richTextMentionOf } from "@vitnode/api/content/rich-text/mentions";
import { UserPreview } from "@vitnode/core/components/user-preview";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ChatPeople } from "@/contract/messages";

import { useMessageFlag } from "./flags";

const MessageCodeBlock = React.lazy(async () => await import("./code-block"));

const MAX_DEPTH = 32;
const MAX_LARGE_EMOJI = 3;
const LARGE_EMOJI =
  /^(?:(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2})\s*){1,3}$/u;

interface RenderContext {
  flagPrefix: string;
  people: ChatPeople;
  viewerId: number | null;
}

const isOffsite = (href: string) =>
  /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href.trim());

const LINK_CLASS =
  "font-medium underline underline-offset-3 wrap-anywhere hover:no-underline";

const MessageLink = ({
  children,
  href,
}: {
  children: React.ReactNode;
  href: string;
}) =>
  isOffsite(href) ? (
    <a
      className={LINK_CLASS}
      href={href}
      rel="noopener noreferrer nofollow ugc"
      target="_blank"
    >
      {children}
    </a>
  ) : (
    <HrefLink className={LINK_CLASS} href={href}>
      {children}
    </HrefLink>
  );

/**
 * Hidden text behind a bar until someone reveals it. The text itself is inert
 * and hidden from screen readers until then, so only the label is read out.
 */
const Spoiler = ({
  children,
  flag,
}: {
  children: React.ReactNode;
  flag: string;
}) => {
  const t = useTranslations("@vitnode/chats.thread");
  const [isRevealed, toggle] = useMessageFlag(flag);
  const reveal = () => {
    toggle(true);
  };

  if (isRevealed) {
    return (
      <span
        className="rounded-xs bg-current/10 box-decoration-clone px-0.5 outline-none"
        tabIndex={-1}
      >
        {children}
      </span>
    );
  }

  return (
    <span
      aria-label={t("spoiler.reveal")}
      className="cursor-pointer touch-manipulation rounded-xs bg-current/25 box-decoration-clone px-0.5 transition-colors duration-150 select-none hover:bg-current/35 motion-reduce:transition-none"
      onClick={reveal}
      onKeyDown={event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        reveal();
      }}
      role="button"
      tabIndex={0}
      title={t("spoiler.reveal")}
    >
      <span aria-hidden className="opacity-0" inert>
        {children}
      </span>
    </span>
  );
};

const Mention = ({
  node,
  people,
  viewerId,
}: {
  node: RichTextNode;
  people: ChatPeople;
  viewerId: number | null;
}) => {
  const mention = richTextMentionOf(node);
  if (!mention) return null;

  const person = people[mention.id];
  const label = `@${person?.name ?? mention.label}`;
  const nameCode = person?.nameCode ?? mention.nameCode;
  const className = cn(
    "rounded-xs px-0.5 font-medium",
    mention.id === viewerId && "bg-current/15",
  );

  return nameCode ? (
    <UserPreview
      className={cn(className, "hover:underline")}
      nameCode={nameCode}
    >
      {label}
    </UserPreview>
  ) : (
    <span className={className}>{label}</span>
  );
};

const MentionAll = () => {
  const t = useTranslations("@vitnode/chats.thread");

  return (
    <span className="rounded-xs bg-current/15 px-0.5 font-medium">
      @{t("mention_all")}
    </span>
  );
};

const applyMark = (
  mark: RichTextMark,
  content: React.ReactNode,
): React.ReactNode => {
  switch (mark.type) {
    case "bold":
      return <strong className="font-semibold">{content}</strong>;
    case "code":
      return (
        <code className="rounded-sm bg-current/10 box-decoration-clone px-1 py-0.5 font-mono text-[0.875em] wrap-anywhere">
          {content}
        </code>
      );
    case "italic":
      return <em>{content}</em>;
    case "link": {
      const href = sanitizeRichTextHref(mark.attrs?.href);

      return href ? <MessageLink href={href}>{content}</MessageLink> : content;
    }
    case "strike":
      return <s>{content}</s>;
    case "underline":
      return <u className="underline-offset-3">{content}</u>;
    default:
      return content;
  }
};

const emojiOf = (node: RichTextNode): string => {
  const { emoji, name } = node.attrs ?? {};
  if (typeof emoji === "string" && emoji !== "") return emoji;

  return typeof name === "string" ? `:${name}:` : "";
};

const renderInline = (
  node: RichTextNode,
  context: RenderContext,
): React.ReactNode => {
  switch (node.type) {
    case "emoji": {
      const { emoji, name, src } = node.attrs ?? {};
      if (typeof emoji !== "string" && typeof src === "string") {
        return (
          <img
            alt={`:${typeof name === "string" ? name : ""}:`}
            className="inline-block size-5 align-text-bottom"
            draggable={false}
            loading="lazy"
            src={src}
          />
        );
      }

      return emojiOf(node);
    }
    case "hardBreak":
      return <br />;
    case "mention":
      return (
        <Mention
          node={node}
          people={context.people}
          viewerId={context.viewerId}
        />
      );
    case "mentionAll":
      return <MentionAll />;
    case "text": {
      let content: React.ReactNode = node.text ?? "";
      for (const mark of (node.marks ?? []).toReversed()) {
        content = applyMark(mark, content);
      }

      return content;
    }
    default:
      return null;
  }
};

const isSpoiler = (node: RichTextNode) =>
  node.marks?.some(mark => mark.type === "spoiler") ?? false;

/** Neighbouring spoiler nodes share one reveal, whatever else formats them. */
const renderInlines = (
  nodes: readonly RichTextNode[],
  path: string,
  context: RenderContext,
): React.ReactNode[] => {
  const output: React.ReactNode[] = [];
  let index = 0;
  while (index < nodes.length) {
    const start = index;
    if (!isSpoiler(nodes[index])) {
      output.push(
        <React.Fragment key={start}>
          {renderInline(nodes[index], context)}
        </React.Fragment>,
      );
      index += 1;
      continue;
    }

    const hidden: React.ReactNode[] = [];
    while (index < nodes.length && isSpoiler(nodes[index])) {
      hidden.push(
        // A message never reorders its nodes, and they have no ids.
        // oxlint-disable-next-line react/no-array-index-key
        <React.Fragment key={index}>
          {renderInline(nodes[index], context)}
        </React.Fragment>,
      );
      index += 1;
    }
    output.push(
      <Spoiler
        flag={`${context.flagPrefix}:spoiler:${path}.${start}`}
        key={start}
      >
        {hidden}
      </Spoiler>,
    );
  }

  return output;
};

const renderBlock = (
  node: RichTextNode,
  path: string,
  context: RenderContext,
  depth: number,
): React.ReactNode => {
  if (depth > MAX_DEPTH) return null;
  const content = node.content ?? [];
  const blocks = () =>
    content.map((child, index) => (
      // A message never reorders its nodes, and they have no ids.
      // oxlint-disable-next-line react/no-array-index-key
      <React.Fragment key={index}>
        {renderBlock(child, `${path}.${index}`, context, depth + 1)}
      </React.Fragment>
    ));

  switch (node.type) {
    case "blockquote":
      return (
        <blockquote className="flex flex-col gap-1 border-s-2 border-current/40 ps-2.5">
          {blocks()}
        </blockquote>
      );
    case "bulletList":
      return (
        <ul className="flex list-disc flex-col gap-0.5 ps-5">{blocks()}</ul>
      );
    case "codeBlock": {
      const code = content.map(child => child.text ?? "").join("");
      const language = sanitizeRichTextCodeLanguage(node.attrs?.language);

      return (
        <React.Suspense
          fallback={
            <pre className="bg-muted text-foreground my-1 max-h-80 w-full overflow-auto rounded-lg p-3 font-mono text-xs leading-relaxed">
              {code}
            </pre>
          }
        >
          <MessageCodeBlock code={code} language={language ?? undefined} />
        </React.Suspense>
      );
    }
    case "listItem":
      return <li>{blocks()}</li>;
    case "orderedList": {
      const start = node.attrs?.start;

      return (
        <ol
          className="flex list-decimal flex-col gap-0.5 ps-5"
          start={typeof start === "number" ? start : undefined}
        >
          {blocks()}
        </ol>
      );
    }
    case "paragraph":
      return content.length > 0 ? (
        <p className="whitespace-pre-wrap">
          {renderInlines(content, path, context)}
        </p>
      ) : (
        <p aria-hidden className="h-[1lh]" />
      );
    default:
      return null;
  }
};

/** Whether the message is only one to three emoji, which are drawn large. */
export const isLargeEmoji = (body: RichTextDocument): boolean => {
  const [paragraph, ...rest] = body.content ?? [];
  if (!paragraph || rest.length > 0 || paragraph.type !== "paragraph") {
    return false;
  }
  const nodes = (paragraph.content ?? []).filter(
    node => node.type !== "text" || node.text?.trim() !== "",
  );
  if (nodes.length === 0) return false;
  if (nodes.every(node => node.type === "emoji")) {
    return nodes.length <= MAX_LARGE_EMOJI;
  }
  const only = nodes.length === 1 ? nodes[0] : null;
  if (only?.type !== "text" || only.marks?.length) return false;

  return LARGE_EMOJI.test(only.text?.trim() ?? "");
};

const hasContent = (node: RichTextNode): boolean =>
  node.type === "text"
    ? node.text?.trim() !== ""
    : node.type === "mention" ||
      node.type === "mentionAll" ||
      node.type === "emoji" ||
      (node.content?.some(hasContent) ?? false);

/** Whether there is anything to read in the body. A message with only files has none. */
export const hasBodyText = (body: null | RichTextDocument): boolean =>
  body !== null && hasContent(body);

/** Whether the body has a code block, which gets the full bubble width. */
export const hasCodeBlock = (body: null | RichTextDocument): boolean =>
  body?.content?.some(node => node.type === "codeBlock") ?? false;

/**
 * A message body as React elements. Only the chats allowlist renders; anything
 * else in the document is dropped. Colors come from the bubble, so it reads on
 * every bubble variant. Works without the editor.
 */
export const ChatRichText = ({
  className,
  content,
  flagPrefix,
  people,
  viewerId,
}: {
  className?: string;
  content: RichTextDocument;
  /** Names this body's revealed spoilers, such as `message:12`. */
  flagPrefix: string;
  people: ChatPeople;
  viewerId: number | null;
}) => (
  <div
    className={cn(
      "flex min-w-0 flex-col gap-1.5",
      isLargeEmoji(content) && "text-4xl leading-tight",
      className,
    )}
    dir="auto"
  >
    {(content.content ?? []).map((node, index) => (
      // A message never reorders its nodes, and they have no ids.
      // oxlint-disable-next-line react/no-array-index-key
      <React.Fragment key={index}>
        {renderBlock(node, String(index), { flagPrefix, people, viewerId }, 0)}
      </React.Fragment>
    ))}
  </div>
);
