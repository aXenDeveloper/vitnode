import { Extension } from "@tiptap/react";

const textAttribute = (name: string, key: string, limit: number) => ({
  default: null,
  parseHTML: (element: HTMLElement) =>
    element.getAttribute(name)?.slice(0, limit) ?? null,
  renderHTML: (attrs: Record<string, unknown>) => {
    const value = attrs[key];
    return typeof value === "string" && value
      ? { [name]: value.slice(0, limit) }
      : {};
  },
});

export const QuoteAttribution = Extension.create({
  name: "quoteAttribution",
  addGlobalAttributes: () => [
    {
      types: ["blockquote"],
      attributes: {
        author: textAttribute("data-quote-author", "author", 120),
        avatar: textAttribute("data-quote-avatar", "avatar", 1024),
        source: textAttribute("data-quote-source", "source", 1024),
        quotedAt: textAttribute("data-quote-date", "quotedAt", 40),
      },
    },
  ],
});
