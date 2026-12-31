import { Extension, Mark } from "@tiptap/react";

const position = (name: string, tag: string, excludes: string) =>
  Mark.create({
    name,
    excludes,
    parseHTML: () => [{ tag }],
    renderHTML: () => [tag, 0],
  });

export const Subscript = position("subscript", "sub", "superscript");
export const Superscript = position("superscript", "sup", "subscript");

export const Abbreviation = Mark.create({
  name: "abbreviation",
  inclusive: false,
  addAttributes: () => ({
    title: {
      default: null,
      parseHTML: element =>
        element.getAttribute("title")?.trim().slice(0, 240) ?? null,
    },
  }),
  parseHTML: () => [{ tag: "abbr[title]" }],
  renderHTML: ({ HTMLAttributes }) => [
    "abbr",
    { title: String(HTMLAttributes.title ?? "").slice(0, 240) },
    0,
  ],
});

export const ParagraphRhythm = Extension.create({
  name: "paragraphRhythm",
  addGlobalAttributes: () => [
    {
      types: ["paragraph", "heading"],
      attributes: {
        indent: {
          default: null,
          parseHTML: el => {
            const value = Number.parseFloat(el.style.marginInlineStart);
            return /^[2468]em$/.test(el.style.marginInlineStart)
              ? value / 2
              : null;
          },
          renderHTML: attrs =>
            typeof attrs.indent === "number" &&
            [1, 2, 3, 4].includes(attrs.indent)
              ? { style: `margin-inline-start: ${attrs.indent * 2}em` }
              : {},
        },
        lineHeight: {
          default: null,
          parseHTML: el =>
            ["1.25", "1.5", "2"].includes(el.style.lineHeight)
              ? el.style.lineHeight
              : null,
          renderHTML: attrs =>
            typeof attrs.lineHeight === "string" &&
            ["1.25", "1.5", "2"].includes(attrs.lineHeight)
              ? { style: `line-height: ${attrs.lineHeight}` }
              : {},
        },
      },
    },
  ],
});
