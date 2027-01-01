import type {
  RichTextDocument,
  RichTextMark,
  RichTextNode,
} from "@vitnode/api/content/rich-text/document";
import type { RichTextElement } from "@vitnode/api/content/rich-text/elements";

import {
  RICH_TEXT_SLOT,
  RICH_TEXT_VOID_TAGS,
  richTextGiphyOf,
  richTextImageVariantsOf,
  richTextMarkElement,
  richTextNodeElement,
  sanitizeRichTextCodeFilename,
  sanitizeRichTextCodeLanguage,
} from "@vitnode/api/content/rich-text/elements";
import { richTextToHtml } from "@vitnode/api/content/rich-text/html";
import { richTextMentionOf } from "@vitnode/api/content/rich-text/mentions";
import { RICH_TEXT_SPOILER_NODE } from "@vitnode/api/content/rich-text/spoiler";
import { cn } from "cn";
import React from "react";

import { useEditorConfig } from "@/components/editor-provider";
import { CodeBlock } from "@/components/ui/code-block";
import {
  isCodeTooLongToStyle,
  PLAIN_TEXT_LANGUAGE,
} from "@/components/ui/code-block-utils";
import {
  LightboxGroup,
  LightboxImage,
  useInLightboxGroup,
} from "@/components/ui/lightbox";

import {
  DeletedUpload,
  isDeletedUploadNode,
  isRestrictedUploadNode,
  RestrictedUpload,
} from "./deleted-upload";
import { GiphyGif } from "./giphy-gif";
import { LinkPreview } from "./link-preview";
import { RichTextMentionLink } from "./mention";
import { Spoiler } from "./spoiler";

export interface RichTextNodeRendererProps {
  children?: React.ReactNode;
  node: RichTextNode;
}

export interface RichTextMarkRendererProps {
  children?: React.ReactNode;
  mark: RichTextMark;
  node: RichTextNode;
}

export type RichTextNodeRenderer = (
  props: RichTextNodeRendererProps,
) => React.ReactNode;

export type RichTextMarkRenderer = (
  props: RichTextMarkRendererProps,
) => React.ReactNode;

export interface RichTextContentProps {
  className?: string;
  /** The document to render. Nothing renders for `null` or `undefined`. */
  content: null | RichTextDocument | undefined;
  /** Custom renderers by mark type (e.g. `link`), replacing the built-in element. */
  marks?: Readonly<Record<string, RichTextMarkRenderer>>;
  /** Custom renderers by node type (e.g. `image`), receiving the rendered children. */
  nodes?: Readonly<Record<string, RichTextNodeRenderer>>;
  /**
   * Images open in a full-screen viewer, all of the document's images as one
   * gallery; inside a `LightboxGroup` they join that gallery instead, e.g. with
   * a cover image around the document. Defaults to `true`; `false` renders
   * plain images.
   */
  zoomImages?: boolean;
}

interface RenderContext {
  marks?: Readonly<Record<string, RichTextMarkRenderer>>;
  nodes?: Readonly<Record<string, RichTextNodeRenderer>>;
  /** The document holds too much code to color and number it. */
  plainCode: boolean;
  zoomImages: boolean;
}

const MAX_DEPTH = 256;

const codeOf = (node: RichTextNode): string =>
  (node.content ?? []).map(child => child.text ?? "").join("");

const codesOf = (document: RichTextNode): string[] => {
  const codes: string[] = [];
  const pending = [document];
  for (let node = pending.pop(); node; node = pending.pop()) {
    if (node.type === "codeBlock") codes.push(codeOf(node));
    else if (Array.isArray(node.content)) {
      for (const child of node.content) pending.push(child);
    }
  }

  return codes;
};

const REACT_PROP_NAMES: Readonly<Record<string, string>> = {
  allowfullscreen: "allowFullScreen",
  checked: "defaultChecked",
  class: "className",
  colspan: "colSpan",
  playsinline: "playsInline",
  referrerpolicy: "referrerPolicy",
  rowspan: "rowSpan",
  srcset: "srcSet",
};

const DRAGGABLE_UPLOAD_TYPES: ReadonlySet<string> = new Set([
  "attachment",
  "image",
  "video",
]);

const uploadDragProps = (
  node: RichTextNode,
): Record<string, unknown> | undefined =>
  DRAGGABLE_UPLOAD_TYPES.has(node.type) &&
  typeof node.attrs?.fileId === "number"
    ? {
        draggable: true,
        onDragStart: (event: React.DragEvent) => {
          event.dataTransfer.effectAllowed = "copy";
          event.dataTransfer.setData(
            "text/html",
            richTextToHtml({ content: [node], type: "doc" }),
          );
        },
      }
    : undefined;

const renderElement = (
  element: RichTextElement,
  slot: React.ReactNode,
  key?: number,
  extraProps?: Record<string, unknown>,
): React.ReactElement => {
  const props: Record<string, unknown> = { key, ...extraProps };
  if (element.attrs) {
    for (const [name, value] of Object.entries(element.attrs)) {
      props[REACT_PROP_NAMES[name] ?? name] = value;
    }
  }
  if (element.style) props.style = element.style;

  if (RICH_TEXT_VOID_TAGS.has(element.tag)) {
    return React.createElement(element.tag, props);
  }

  if (
    element.children?.length === 1 &&
    element.children[0] === RICH_TEXT_SLOT
  ) {
    return React.createElement(element.tag, props, slot);
  }

  const children: React.ReactNode[] = [];
  for (const child of element.children ?? []) {
    if (child === RICH_TEXT_SLOT) children.push(slot);
    else if (typeof child === "string") children.push(child);
    else children.push(renderElement(child, slot));
  }

  return React.createElement(element.tag, props, ...children);
};

const ownEntry = <T,>(
  record: Readonly<Record<string, T>> | undefined,
  key: string,
): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;

const renderText = (
  node: RichTextNode,
  key: number,
  context: RenderContext,
): React.ReactElement => {
  let content: React.ReactNode = typeof node.text === "string" ? node.text : "";

  const marks = node.marks ?? [];
  for (let i = marks.length - 1; i >= 0; i--) {
    const mark = marks[i];
    const Override = ownEntry(context.marks, mark.type);
    if (Override) {
      content = (
        <Override mark={mark} node={node}>
          {content}
        </Override>
      );
      continue;
    }

    const element = richTextMarkElement(mark);
    if (element) content = renderElement(element, content);
  }

  return <React.Fragment key={key}>{content}</React.Fragment>;
};

const renderNode = (
  node: RichTextNode,
  key: number,
  context: RenderContext,
  depth: number,
): null | React.ReactElement => {
  if (depth > MAX_DEPTH || typeof node !== "object") return null;
  if (node.type === "text") return renderText(node, key, context);

  const children = Array.isArray(node.content)
    ? node.content.map((child, index) =>
        renderNode(child, index, context, depth + 1),
      )
    : null;

  const isSpoiler = node.type === RICH_TEXT_SPOILER_NODE;
  // Its own gallery, so swiping through the document's images never lands on
  // one inside a closed spoiler.
  const content =
    isSpoiler && context.zoomImages ? (
      <LightboxGroup>{children}</LightboxGroup>
    ) : (
      children
    );

  const Override = ownEntry(context.nodes, node.type);
  if (Override) {
    return (
      <Override key={key} node={node}>
        {content}
      </Override>
    );
  }

  if (isSpoiler) return <Spoiler key={key}>{content}</Spoiler>;

  if (isDeletedUploadNode(node)) {
    return <DeletedUpload attrs={node.attrs} key={key} type={node.type} />;
  }

  if (isRestrictedUploadNode(node)) return <RestrictedUpload key={key} />;

  if (
    node.type === "paragraph" &&
    node.content?.length === 1 &&
    node.content[0].type === "text"
  ) {
    const link = node.content[0].marks?.find(mark => mark.type === "link");
    const mode = link?.attrs?.presentation;
    const href = link?.attrs?.href;
    if ((mode === "card" || mode === "embed") && typeof href === "string") {
      return (
        <LinkPreview embed={mode === "embed"} href={href} key={key}>
          {children}
        </LinkPreview>
      );
    }
  }

  if (node.type === "mention") {
    const mention = richTextMentionOf(node);

    return mention ? <RichTextMentionLink key={key} mention={mention} /> : null;
  }

  if (node.type === "blockquote" && typeof node.attrs?.author === "string") {
    const quote = richTextNodeElement(node);
    if (
      quote &&
      ((node.content?.length ?? 0) > 3 ||
        JSON.stringify(node.content ?? []).length > 1200)
    ) {
      return (
        <details key={key} className="my-3">
          <summary className="cursor-pointer text-sm font-medium">
            {node.attrs.author.slice(0, 120)} · …
          </summary>
          {renderElement(quote, children)}
        </details>
      );
    }
  }

  if (node.type === "codeBlock") {
    const language = sanitizeRichTextCodeLanguage(node.attrs?.language);

    return (
      <CodeBlock
        code={codeOf(node)}
        filename={
          sanitizeRichTextCodeFilename(node.attrs?.filename) ?? undefined
        }
        key={key}
        language={
          language === PLAIN_TEXT_LANGUAGE ? undefined : (language ?? undefined)
        }
        plain={context.plainCode}
        showLineNumbers={node.attrs?.lineNumbers !== false}
      />
    );
  }

  const element = richTextNodeElement(node);

  if (node.type === "giphy" && element) {
    const gif = richTextGiphyOf(node.attrs);

    return renderElement(
      { ...element, children: [RICH_TEXT_SLOT] },
      gif && <GiphyGif gif={gif} />,
      key,
    );
  }

  if (context.zoomImages && node.type === "image" && element) {
    const image = element.children?.[0];
    if (typeof image === "object") {
      const attrs = image.attrs ?? {};
      const size = (value: unknown) =>
        typeof value === "number" ? value : undefined;

      return renderElement(
        { ...element, children: [RICH_TEXT_SLOT] },
        <LightboxImage
          alt={typeof attrs.alt === "string" ? attrs.alt : ""}
          className="w-full"
          data-file-id={attrs["data-file-id"]}
          height={size(attrs.height)}
          placeholder={
            typeof node.attrs?.placeholder === "string"
              ? node.attrs.placeholder
              : null
          }
          sizes={typeof attrs.sizes === "string" ? attrs.sizes : undefined}
          src={String(attrs.src)}
          variants={richTextImageVariantsOf(node.attrs)}
          width={size(attrs.width)}
        />,
        key,
        uploadDragProps(node),
      );
    }
  }

  return element ? (
    renderElement(element, children, key, uploadDragProps(node))
  ) : (
    <React.Fragment key={key}>{children}</React.Fragment>
  );
};

const RichTextGallery = ({
  children,
}: {
  children: React.ReactNode;
}): React.ReactNode =>
  useInLightboxGroup() ? children : <LightboxGroup>{children}</LightboxGroup>;

/**
 * Renders a stored rich-text document as React elements, without an editor
 * and without `dangerouslySetInnerHTML`. Built-in nodes and marks map to
 * sanitised HTML elements; unknown ones render only their children unless
 * `nodes` or `marks` supplies a renderer. An `@mention` links to the
 * member's current profile with the preview card, and a code block is a
 * `CodeBlock` with syntax colors and a copy button. Images load the size that
 * fits (`srcset` from upload variants), blur in from their placeholder and
 * open in a full-screen viewer, the document's images as one gallery (turn
 * that off with `zoomImages={false}`). Inside a `LightboxGroup` they join the
 * surrounding gallery. A spoiler stays closed until the reader opens it, and its
 * images are a gallery of their own. Clicking a GIF pauses or plays it.
 * Universal - works in SSR.
 */
export const RichTextContent = ({
  className,
  content,
  marks,
  nodes,
  zoomImages = true,
}: RichTextContentProps) => {
  const { contributions } = useEditorConfig();
  if (!content || typeof content !== "object") return null;

  const rendered = (
    <div className={cn("tiptap", className)}>
      {renderNode(
        content,
        0,
        {
          marks: contributions?.length
            ? {
                ...Object.fromEntries(
                  contributions.flatMap(item =>
                    Object.entries(item.marks ?? {}),
                  ),
                ),
                ...marks,
              }
            : marks,
          nodes: contributions?.length
            ? {
                ...Object.fromEntries(
                  contributions.flatMap(item =>
                    Object.entries(item.nodes ?? {}),
                  ),
                ),
                ...nodes,
              }
            : nodes,
          plainCode: isCodeTooLongToStyle(codesOf(content)),
          zoomImages,
        },
        0,
      )}
    </div>
  );

  return zoomImages ? <RichTextGallery>{rendered}</RichTextGallery> : rendered;
};
