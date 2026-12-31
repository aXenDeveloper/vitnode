import type { z } from "zod";

import {
  parseContentConflict,
  parseContentDeliveryConflict,
  parseContentDuplicateRejection,
  parseContentInvalidInput,
  parseContentScheduleRejection,
  parseContentTranslationConflict,
  parseContentUnprocessable,
} from "@vitnode/api/content/conflicts";

import type { ContentMutationResult } from "../content-mutation";
import type { ContentApiRequest } from "../content-request";

import { contentApiFetch } from "../content-request";

/** One content request's answer: the parsed body, or the text of a refusal. */
export interface ContentFetchResult<TData> {
  data?: TData;
  error?: string;
  status: number;
}

/** The sentence a body that does not match the content type's schema gets. */
export const CONTENT_SCHEMA_MISMATCH =
  "The API returned a response this content type does not describe.";

export const unreachableContentResult = (
  error: unknown,
): ContentFetchResult<never> => ({
  error: error instanceof Error ? error.message : "",
  status: 500,
});

export const sendContentApiRequest = async <TSchema extends z.ZodType>(
  request: ContentApiRequest,
  schema?: TSchema,
): Promise<ContentFetchResult<z.infer<TSchema>>> => {
  let payload: unknown;
  let status: number;

  try {
    const response = await contentApiFetch(request);
    status = response.status;
    if (!response.ok) return { error: await response.text(), status };

    payload = await response.json();
  } catch (error) {
    return unreachableContentResult(error);
  }

  if (!schema) return { data: payload as z.infer<TSchema>, status };

  const parsed = schema.safeParse(payload);
  if (!parsed.success) return { error: CONTENT_SCHEMA_MISMATCH, status };

  return { data: parsed.data, status };
};

export const contentWriteSucceeded = (
  result: { error?: string; status: number },
  status: number,
): boolean => result.status === status && result.error === undefined;

export const contentFailureResult = (result: {
  error?: string;
  status: number;
}): ContentMutationResult => ({
  conflict: parseContentConflict(result.error) ?? undefined,
  delivery: parseContentDeliveryConflict(result.error) ?? undefined,
  duplicate: parseContentDuplicateRejection(result.error) ?? undefined,
  error: result.error ?? "",
  invalid: parseContentInvalidInput(result.error) ?? undefined,
  rejection: parseContentScheduleRejection(result.error) ?? undefined,
  status: result.status,
  translationConflict:
    parseContentTranslationConflict(result.error) ?? undefined,
  unprocessable: parseContentUnprocessable(result.error) ?? undefined,
});

export const contentVersionOf = (
  row?: Record<string, unknown>,
): number | undefined =>
  typeof row?.version === "number" ? row.version : undefined;
