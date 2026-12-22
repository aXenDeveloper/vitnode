import type { ContentLabelTranslator } from "@vitnode/api/content/admin/labels";

import {
  contentI18nKeys,
  contentNouns,
  humanizeFieldName,
} from "@vitnode/api/content/admin/labels";

import type { RegisteredFrontendContentType } from "@/content/admin/registry";

export interface ContentLabels {
  desc: string | undefined;
  labelEnum: (field: string, value: string) => string;
  labelField: (name: string) => string;
  labelSection: (name: string) => { desc: string | undefined; title: string };
  plural: string;
  singular: string;
  title: string;
}

export type ContentRouteLabels = Pick<
  ContentLabels,
  "desc" | "plural" | "singular" | "title"
>;

/**
 * A content type's noun for a message, in both spellings: `name` as its label
 * is written ("Article") and `noun` for the middle of a sentence ("article").
 * Acronyms and mixed-case names ("FAQ", "YouTube video") keep their capitals.
 */
export const contentNounArgs = (
  name: string,
): { name: string; noun: string } => ({
  name,
  noun: /^\p{Lu}[^\p{Lu}\s]*(?:\s|$)/u.test(name)
    ? name.charAt(0).toLocaleLowerCase() + name.slice(1)
    : name,
});

/** {@link ContentLabels}, narrowed to what a loader may return. */
export const contentRouteLabels = ({
  desc,
  plural,
  singular,
  title,
}: ContentLabels): ContentRouteLabels => ({ desc, plural, singular, title });

export const contentLabelsFrom = (
  entry: Pick<RegisteredFrontendContentType, "definition" | "pluginId">,
  t: ContentLabelTranslator,
): ContentLabels => {
  const { definition, pluginId } = entry;
  const keys = contentI18nKeys(definition, pluginId);

  return {
    desc: t.has(keys.desc) ? t(keys.desc) : undefined,
    labelEnum: (field, value) => {
      const key = keys.enumValue(field, value);

      return t.has(key) ? t(key) : humanizeFieldName(value);
    },
    labelField: name => {
      const key = keys.field(name);

      return t.has(key) ? t(key) : humanizeFieldName(name);
    },
    labelSection: name => {
      const section = keys.section(name);

      return {
        desc: t.has(section.desc) ? t(section.desc) : undefined,
        title: t.has(section.title)
          ? t(section.title)
          : humanizeFieldName(name),
      };
    },
    ...contentNouns(definition, pluginId, t),
  };
};

export const contentRouteNamespaces = (pluginId: string): string[] => [
  "core.global",
  "core.access",
  "core.content",
  pluginId,
];
