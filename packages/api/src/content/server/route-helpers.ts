import type { z } from "@hono/zod-openapi";
import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import type { ContentIdOf, ContentIdStrategy } from "../ids";
import type {
  ContentLocalizedFieldName,
  ContentTranslationRow,
} from "../types";
import type { ContentTranslationEditorialOutcome } from "./translation-editorial-service";

import { CONTENT_SERIAL_MAX, parseContentId } from "../ids";

export const identifier = (c: Context): number => {
  const value = Number(c.req.param("id"));
  if (!Number.isInteger(value) || value <= 0 || value > CONTENT_SERIAL_MAX) {
    throw new HTTPException(400, { message: "Invalid identifier." });
  }

  return value;
};

export const contentIdentifier = <
  TDefinition extends { idStrategy: ContentIdStrategy },
>(
  c: Context,
  definition: TDefinition,
): ContentIdOf<TDefinition> => {
  if (definition.idStrategy === "serial") {
    return identifier(c) as ContentIdOf<TDefinition>;
  }

  const value = parseContentId(definition.idStrategy, c.req.param("id"));
  if (value === null) {
    throw new HTTPException(400, { message: "Invalid identifier." });
  }

  return value as ContentIdOf<TDefinition>;
};

/**
 * The validated payload, re-read through the schema that produced it, as
 * `c.req.valid()` cannot infer through a generic route config.
 */
export const readJson = async <TValue>(
  c: Context,
  schema: z.ZodType<TValue>,
): Promise<TValue> => schema.parse(await c.req.json());

export const readOptionalJson = async <TValue>(
  c: Context,
  schema: z.ZodType<TValue>,
): Promise<TValue> => {
  const contentType = c.req.header("content-type") ?? "";
  if (!contentType.toLowerCase().includes("json")) return schema.parse({});

  const text = await c.req.text();

  return schema.parse(text.trim() === "" ? {} : JSON.parse(text));
};

export const jsonBody = (schema: z.ZodType) => ({
  content: { "application/json": { schema } },
});

export const jsonResponse = (schema: z.ZodType, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

/**
 * Turns a bare repository result into the outcome the effects expect, for every
 * mutation of a localized content type without `editorial`: there is no
 * revision id, but `translation_published` and friends still fire, as they are
 * gated on localization and publication only.
 */
export const plainOutcome = <TDefinition>(
  operation: ContentTranslationEditorialOutcome<TDefinition>["operation"],
  row: ContentTranslationRow<TDefinition>,
  {
    changed = true,
    changedFields = [],
  }: {
    changed?: boolean;
    changedFields?: ContentLocalizedFieldName<TDefinition>[];
  } = {},
): ContentTranslationEditorialOutcome<TDefinition> => ({
  changed,
  changedFields,
  languageId: row.languageId,
  locale: row.locale,
  operation,
  previousSlug: null,
  restoredFromRevisionId: null,
  revisionId: null,
  row,
  version: row.version,
});
