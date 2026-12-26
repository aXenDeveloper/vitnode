import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/api/content/rich-text";
import type { RichTextNodeRenderer } from "@vitnode/core/components/rich-text";

import {
  richTextToPlainText,
  sanitizeRichTextHref,
} from "@vitnode/api/content/rich-text";
import { RichTextContent } from "@vitnode/core/components/rich-text";
import { Step, Steps } from "fumadocs-ui/components/steps";
import { Tab, Tabs } from "fumadocs-ui/components/tabs";
import { Children, createContext, createElement, use, useMemo } from "react";

import { Callout } from "../ui/callout";
import { Card } from "../ui/card";
import { docsOutline, headingLevel, isTabGroup } from "./rich-text";

// Interpret only the templates supported by the editor. Reuse the sanitized
// React children for every block, including content nested inside a tab.
const Quote: RichTextNodeRenderer = ({ node, children }) => {
  const blocks = node.content ?? [];
  if (isTabGroup(node)) {
    const rendered = Children.toArray(children);
    const tabs = blocks.flatMap((block, start) =>
      block.type === "heading" && headingLevel(block) === 3
        ? [{ label: richTextToPlainText(block), start }]
        : [],
    );
    const labels = tabs.map(tab => tab.label);
    if (
      labels.every(Boolean) &&
      new Set(labels.map(label => label.toLowerCase().replace(/\s+/g, "-")))
        .size === labels.length
    ) {
      return (
        <Tabs items={labels}>
          {tabs.map(({ start, label }, index) => (
            <Tab key={label} value={label}>
              {rendered.slice(start + 1, tabs[index + 1]?.start)}
            </Tab>
          ))}
        </Tabs>
      );
    }
  }
  const [paragraph] = blocks;
  if (
    blocks.length === 1 &&
    paragraph.type === "paragraph" &&
    paragraph.content?.length === 1
  ) {
    const [item] = paragraph.content;
    const link = item.marks?.find(mark => mark.type === "link");
    const href = sanitizeRichTextHref(link?.attrs?.href);
    if (item.type === "text" && item.text && href) {
      return <Card href={href} title={item.text} />;
    }
  }
  return <Callout>{children}</Callout>;
};

const NumberedSteps: RichTextNodeRenderer = ({ children }) => (
  <Steps>
    {Children.map(children, child => (
      <Step>{child}</Step>
    ))}
  </Steps>
);

const Outline = createContext<{
  ids: Map<RichTextNode, string>;
  steps: Set<RichTextNode>;
}>({ ids: new Map(), steps: new Set() });

    const ListItem: RichTextNodeRenderer = ({ children, node }) =>
      use(Outline).steps.has(node) ? <>{children}</> : <li>{children}</li>;
    const Heading: RichTextNodeRenderer = ({ node, children }) => {
      const id = use(Outline).ids.get(node);
      return createElement(
        `h${headingLevel(node)}`,
        { id, className: "scroll-mt-24" },
        id ? (
          <a
            className="text-inherit no-underline hover:underline"
            href={`#${id}`}
          >
            {children}
          </a>
        ) : (
          children
        ),
      );
    };

const nodes = { heading: Heading, blockquote: Quote, orderedList: NumberedSteps, listItem: ListItem };

/** Shared renderer for preview and published AdminCP content. */
export const DocsArticle = ({ content }: { content: RichTextDocument }) => {
  const outline = useMemo(() => {
    const { ids } = docsOutline(content);
    const steps = new Set<RichTextNode>();
    const visit = (node: RichTextNode) => {
      if (node.type === "orderedList")
        node.content?.forEach(item => steps.add(item));
      node.content?.forEach(visit);
    };
    visit(content);
    return { ids, steps };
  }, [content]);
  return <Outline value={outline}><RichTextContent content={content} nodes={nodes} /></Outline>;
};
