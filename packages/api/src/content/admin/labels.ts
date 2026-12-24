import type { AnyContentTypeDefinition } from "../types";

export type ContentLabelSubject = Pick<AnyContentTypeDefinition, "id">;

/**
 * Turns `publishedAt` into "Published at" - the fallback whenever a plugin has
 * not translated a field name.
 */
export const humanizeFieldName = (name: string): string => {
  // Sentence case, not title case: "Published at" reads better as a form label
  // than "Published At".
  const spaced = name
    .replace(
      /([a-z0-9])([A-Z])/g,
      (_match, before: string, upper: string) =>
        `${before} ${upper.toLowerCase()}`,
    )
    .replace(/[_-]+/g, " ")
    .trim();

  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/** `example.article` -> `article`; `example.kb.article` -> `kb_article`. */
export const contentEntityKey = (contentTypeId: string): string =>
  contentTypeId.split(".").slice(1).join("_");

/**
 * A readable name for the record, derived from its id: `blog.post` -> "Post".
 * For the places a translation cannot reach: an OpenAPI description, an API
 * error message, and the AdminCP before anything is translated. The noun a
 * person reads comes from `{pluginId}.content.{entity}.label`.
 */
export const contentTypeName = (contentTypeId: string): string =>
  humanizeFieldName(contentEntityKey(contentTypeId));

/**
 * The i18n keys the generated AdminCP looks up, all under the owning plugin's
 * namespace. Every one is optional - `t.has(key)` decides, and the definition's
 * own labels are the fallback.
 */
export const contentI18nKeys = (
  definition: ContentLabelSubject,
  pluginId: string,
) => {
  const base = `${pluginId}.content.${contentEntityKey(definition.id)}`;

  return {
    desc: `${base}.desc`,
    enumValue: (field: string, value: string) =>
      `${base}.enums.${field}.${value}`,
    field: (field: string) => `${base}.fields.${field}`,
    /**
     * The record's own noun, as a cardinal plural message: `"{count, plural,
     * one {Article} other {Articles}}"`. One key rather than a
     * `singular`/`plural` pair, because Polish needs `one`, `few` and `many`.
     */
    label: `${base}.label`,
    /** One generated form section's heading and its optional lead-in. */
    section: (name: string) => ({
      desc: `${base}.form.${name}.desc`,
      title: `${base}.form.${name}.title`,
    }),
    title: `${base}.title`,
  };
};

/**
 * The translator shape these lookups need. `getTranslations` and
 * `useTranslations` type their keys as a union of every message, which a key
 * assembled at runtime cannot satisfy. Check `has` before reading a message.
 */
export interface ContentLabelTranslator {
  (key: string, values?: Record<string, number | string>): string;
  has: (key: string) => boolean;
}

/**
 * A content type's noun, and the heading of its screen, in the reader's
 * language. The one place this fallback chain lives, so the sidebar item, the
 * list heading and every "Create {name}" dialog agree. It ends at the name
 * derived from the id, identical in every number and language.
 */
export const contentNouns = (
  definition: ContentLabelSubject,
  pluginId: string,
  t: ContentLabelTranslator,
): { plural: string; singular: string; title: string } => {
  const keys = contentI18nKeys(definition, pluginId);
  const fallback = contentTypeName(definition.id);
  /**
   * `count` selects the form through ICU. `2` asks for the bare plural: `other`
   * in English and `few` in Polish ("Articles", "Artykuły"), where `5` would
   * select Polish's genitive `many`.
   */
  const noun = (count: number): string =>
    t.has(keys.label) ? t(keys.label, { count }) : fallback;
  const plural = noun(2);

  return {
    plural,
    singular: noun(1),
    // An explicit `title` may differ from the noun ("Blog articles").
    title: t.has(keys.title) ? t(keys.title) : plural,
  };
};
