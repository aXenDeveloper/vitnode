import type { RichTextDocument } from "@vitnode/core/content/rich-text";
import type { MultiLangValue } from "@vitnode/core/lib/helpers/multi-lang";

import { richTextToPlainText } from "@vitnode/core/content/rich-text";
import {
  findLangValue,
  getLangValue,
} from "@vitnode/core/lib/helpers/multi-lang";

export const TRANSLATED_FIELDS = [
  "title",
  "friendlyUrl",
  "content",
  "coverImageAlt",
] as const;

export type TranslatedField = (typeof TRANSLATED_FIELDS)[number];

export const REQUIRED_TRANSLATED_FIELDS = [
  "title",
  "friendlyUrl",
  "content",
] as const satisfies readonly TranslatedField[];

export const RECOMMENDED_LENGTH = {
  coverImageAlt: 125,
  title: 60,
} as const;

export type ArticleTextField = Exclude<TranslatedField, "content">;

export type ArticleValues = Partial<
  Record<ArticleTextField, MultiLangValue>
> & {
  categoryId?: unknown;
  content?: MultiLangValue<null | RichTextDocument>;
  coverImage?: unknown;
};

export const articleContent = (
  values: ArticleValues,
  locale: string,
): null | RichTextDocument => findLangValue(values.content, locale) ?? null;

export const fieldText = (
  values: ArticleValues,
  field: TranslatedField,
  locale: string,
): string =>
  field === "content"
    ? richTextToPlainText(articleContent(values, locale))
    : getLangValue(values[field], locale).trim();

export const hasFieldText = (
  values: ArticleValues,
  field: TranslatedField,
  locale: string,
): boolean => fieldText(values, field, locale) !== "";

export type FieldStatus = "done" | "missing" | "unavailable";

export const translatedFieldStatus = (
  values: ArticleValues,
  field: TranslatedField,
  { source, target }: { source: string; target: string },
): FieldStatus => {
  if (hasFieldText(values, field, target)) return "done";

  return hasFieldText(values, field, source) ? "missing" : "unavailable";
};

export type ArticleCheck =
  | { id: "alt"; missing: string[]; ok: boolean }
  | { id: "cover"; ok: boolean }
  | { id: "outdated"; ok: boolean; outdated: string[] }
  | { id: "title"; ok: boolean; tooLong: string[] }
  | { id: "translations"; missing: Record<string, number>; ok: boolean };

export const articleChecks = ({
  locales,
  outdated,
  source,
  values,
}: {
  locales: readonly string[];
  outdated: readonly string[];
  source: string;
  values: ArticleValues;
}): ArticleCheck[] => {
  // Only inspect a source field if a translation lacks it. Reading the
  // article body walks the entire document, so do this at most once.
  const sourceFields: Partial<Record<TranslatedField, boolean>> = {};
  const available = (field: TranslatedField) =>
    (sourceFields[field] ??= hasFieldText(values, field, source));
  const tooLong: string[] = [];
  const missingAlt: string[] = [];
  const missing: [string, number][] = [];
  const hasCover =
    values.coverImage !== null && values.coverImage !== undefined;
  for (const locale of locales) {
    const title = fieldText(values, "title", locale);
    if (title.length > RECOMMENDED_LENGTH.title) tooLong.push(locale);
    const isSource = locale === source;
    const slug = !isSource && hasFieldText(values, "friendlyUrl", locale);
    const body = !isSource && hasFieldText(values, "content", locale);
    if (
      hasCover &&
      (isSource || title || slug || body) &&
      !hasFieldText(values, "coverImageAlt", locale)
    )
      missingAlt.push(locale);
    if (!isSource) {
      const completed = { title, friendlyUrl: slug, content: body };
      const count = REQUIRED_TRANSLATED_FIELDS.filter(
        field => !completed[field] && available(field),
      ).length;
      if (count) missing.push([locale, count]);
    }
  }

  return [
    { id: "title", ok: tooLong.length === 0, tooLong },
    { id: "cover", ok: hasCover },
    { id: "alt", missing: missingAlt, ok: missingAlt.length === 0 },
    {
      id: "translations",
      missing: Object.fromEntries(missing),
      ok: missing.length === 0,
    },
    { id: "outdated", ok: outdated.length === 0, outdated: [...outdated] },
  ];
};
