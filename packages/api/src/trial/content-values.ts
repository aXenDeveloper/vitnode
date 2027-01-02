import type { ContentFieldDescriptor } from "@/content/types";

import { markdownToRichText } from "@/setup/markdown";

/** What the trial writes, also to find it in the search. */
export const TEXT = "Test by vitnode check";

const textWithin = ({
  maxLength = TEXT.length,
  minLength = 0,
}: {
  maxLength?: number;
  minLength?: number;
}): string => TEXT.padEnd(minLength, ".").slice(0, maxLength);

/**
 * A value the public form of a content type takes for a field, or `undefined`
 * for a kind nobody can make up, like a file. Relations and containers point at
 * records of the site, so they are not this function's to choose.
 */
export const contentValue = (field: ContentFieldDescriptor): unknown => {
  switch (field.kind) {
    case "boolean":
      return false;
    case "dateTime":
      return new Date(Date.now() + 86_400_000).toISOString();
    case "enum":
      return field.values[0];
    case "number":
      return field.min ?? Math.min(1, field.max ?? 1);
    case "richText":
      return markdownToRichText(TEXT);
    case "text":
    case "textarea":
      return textWithin(field);
    default:
      return undefined;
  }
};
