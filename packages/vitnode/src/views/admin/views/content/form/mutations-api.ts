import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentPublicationAction } from "@vitnode/api/content/publication";
import type { ContentVisibilityAction } from "@vitnode/api/content/visibility";

import { CONTENT_OPTIONS_LIMIT } from "@vitnode/api/content/const";
import { contentAnyIdSchema } from "@vitnode/api/content/ids";
import { z } from "zod";

import type {
  ContentMutationResult,
  ContentRowResult,
  ContentTranslationInput,
  TranslationRow,
} from "../content-mutation";
import type { ContentApiTarget } from "../content-request";
import type { ContentOption } from "../lib/field-component";

import {
  contentFailureResult as failure,
  sendContentApiRequest as send,
  contentWriteSucceeded as succeeded,
  contentVersionOf as versionOf,
} from "../lib/api-result";

/** Anything the generated routes return: an identifier plus the row's fields. */
const zodRow = z.object({ id: contentAnyIdSchema }).loose();

const zodPublicationResult = z.object({ changed: z.boolean(), row: zodRow });

const zodTranslationList = z.object({
  edges: z.array(z.object({ locale: z.string() }).loose()),
});

const zodOptions = z.object({
  items: z.array(
    z.object({
      avatarColor: z.string().optional(),
      color: z.string().optional(),
      label: z.string(),
      nameCode: z.string().optional(),
      value: contentAnyIdSchema,
    }),
  ),
});

export const createContentInBrowser = async (
  target: ContentApiTarget,
  values: Record<string, unknown>,
): Promise<ContentMutationResult> => {
  const result = await send({ body: values, method: "post", target }, zodRow);

  if (!succeeded(result, 201)) return failure(result);

  return { id: result.data?.id ?? 0 };
};

export const editContentInBrowser = async (
  target: ContentApiTarget,
  {
    editorial,
    expectedVersion,
    id,
    values,
  }: {
    /** Whether this content type's `PUT` takes a precondition at all. */
    editorial: boolean;
    expectedVersion?: number;
    id: ContentId;
    values: Record<string, unknown>;
  },
): Promise<ContentMutationResult> => {
  const result = await send(
    {
      body: editorial ? { expectedVersion, values } : values,
      method: "put",
      path: `/${id}`,
      target,
    },
    zodRow,
  );

  if (!succeeded(result, 200)) return failure(result);

  return { version: versionOf(result.data) };
};

/**
 * Creates a record and its translations in one transaction: the server refuses
 * a record that does not exist in its default language.
 */
export const createLocalizedContentInBrowser = async (
  target: ContentApiTarget,
  values: Record<string, unknown>,
  translations: ContentTranslationInput[],
): Promise<ContentMutationResult> => {
  const result = await send(
    {
      body: { translations, values },
      method: "post",
      path: "/localized",
      target,
    },
    zodRow,
  );

  if (!succeeded(result, 201)) return failure(result);

  const created = result.data?.id ?? 0;

  return {
    id: created,
    translations: (await listContentTranslationsInBrowser(target, created))
      .edges,
  };
};

/**
 * Saves the shared fields and every changed language, in one transaction.
 *
 * `values` is `undefined` when no shared field moved, and only changed languages
 * are listed, so a Polish-only edit bumps the Polish version and nothing else.
 */
export const editLocalizedContentInBrowser = async (
  target: ContentApiTarget,
  {
    expectedVersion,
    id,
    translations,
    values,
  }: {
    expectedVersion?: number;
    id: ContentId;
    translations: ContentTranslationInput[];
    values: Record<string, unknown> | undefined;
  },
): Promise<ContentMutationResult> => {
  if (values === undefined && translations.length === 0) {
    return { unchanged: true };
  }

  const result = await send(
    {
      body: {
        ...(expectedVersion === undefined ? {} : { expectedVersion }),
        translations,
        ...(values === undefined ? {} : { values }),
      },
      method: "put",
      path: `/${id}/localized`,
      target,
    },
    zodRow,
  );

  if (!succeeded(result, 200)) return failure(result);

  const list = await listContentTranslationsInBrowser(target, id);

  return {
    translations: list.error === undefined ? list.edges : undefined,
    version: versionOf(result.data),
  };
};

/**
 * Publishes or unpublishes. Both routes are idempotent: repeating one is a `200`
 * with `changed: false`.
 */
export const setContentPublishedInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
  action: ContentPublicationAction,
): Promise<ContentMutationResult> => {
  const result = await send(
    { method: "post", path: `/${id}/${action}`, target },
    zodPublicationResult,
  );

  if (!succeeded(result, 200)) return failure(result);

  return { version: versionOf(result.data?.row) };
};

export const setContentHiddenInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
  action: ContentVisibilityAction,
  expectedVersion?: number,
): Promise<ContentMutationResult> => {
  const result = await send(
    {
      ...(expectedVersion === undefined ? {} : { body: { expectedVersion } }),
      method: "post",
      path: `/${id}/${action}`,
      target,
    },
    zodPublicationResult,
  );

  if (!succeeded(result, 200)) return failure(result);

  return { version: versionOf(result.data?.row) };
};

/** Re-reads one record - for the conflict banner and for missing collections. */
export const readContentRowInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
): Promise<ContentRowResult> => {
  const result = await send({ method: "get", path: `/${id}`, target }, zodRow);

  if (!succeeded(result, 200)) {
    return { error: result.error ?? "", status: result.status };
  }

  return { row: result.data };
};

/** Every language one record exists in, values included, in one request. */
export const listContentTranslationsInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
): Promise<{ edges: TranslationRow[]; error?: string }> => {
  const result = await send(
    { method: "get", path: `/${id}/translations`, target },
    zodTranslationList,
  );

  if (!succeeded(result, 200) || !result.data) {
    return { edges: [], error: result.error ?? "" };
  }

  return { edges: result.data.edges as unknown as TranslationRow[] };
};

/**
 * Backs the `relation` and `user` pickers. Gated by the content type's own
 * `can_view`, so an editor can pick an author without access to the member list.
 *
 * @throws When the lookup fails, so a picker shows an error instead of an empty
 * list.
 */
export const loadContentOptionsInBrowser = async (
  target: ContentApiTarget,
  field: string,
  search: string,
  ids?: ContentId[],
): Promise<ContentOption[]> => {
  const result = await send(
    {
      method: "get",
      path: `/options/${encodeURIComponent(field)}`,
      query: ids ? { ids: ids.join(",") } : { search },
      target,
    },
    zodOptions,
  );

  if (!succeeded(result, 200) || !result.data) {
    throw new Error(result.error ?? `The lookup answered ${result.status}.`);
  }

  return (
    result.data.items
      // The limit is for a search; a lookup is bounded by the ids it asks for.
      .slice(0, ids ? ids.length : CONTENT_OPTIONS_LIMIT)
      .map(item => ({ ...item, value: String(item.value) }))
  );
};
