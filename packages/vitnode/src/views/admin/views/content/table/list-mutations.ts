import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentPublicationAction } from "@vitnode/api/content/publication";
import type { ContentVisibilityAction } from "@vitnode/api/content/visibility";

import type { ContentMutationResult } from "../content-mutation";
import type { ContentApiRequest, ContentApiTarget } from "../content-request";

import { contentApiFetch } from "../content-request";
import { contentFailureResult } from "../lib/api-result";

export type ContentRowMutationResult = ContentMutationResult & {
  status: number;
};

/** A `500`, or the API being unreachable, as a result rather than a throw. */
const UNREACHABLE: ContentRowMutationResult = {
  error: "The API could not be reached.",
  status: 500,
};

const mutate = async (
  request: ContentApiRequest,
): Promise<{ response?: Response; result: ContentRowMutationResult }> => {
  let response: Response;

  try {
    response = await contentApiFetch(request);
  } catch {
    return { result: UNREACHABLE };
  }

  const { status } = response;
  if (response.ok) return { response, result: { status } };

  const failure = contentFailureResult({
    error: await response.text(),
    status,
  });

  return { result: { ...failure, status } };
};

export interface ContentRowMutationArgs {
  id: ContentId;
  target: ContentApiTarget;
}

export const setContentPublicationInBrowser = async ({
  action,
  id,
  target,
}: ContentRowMutationArgs & {
  /** The transition to perform, from `contentPublicationTransition`. */
  action: ContentPublicationAction;
}): Promise<ContentRowMutationResult> =>
  (
    await mutate({
      method: "post",
      path: `/${id}/${action}`,
      target,
    })
  ).result;

export interface ContentDuplicateInput {
  overrides?: Record<string, unknown>;
  translations?: Record<string, Record<string, unknown>>;
}

export interface ContentDuplicatePayload {
  id: ContentId;
  locales: string[];
  row: Record<string, unknown>;
  skippedLocales: string[];
  sourceId: ContentId;
}

export type ContentDuplicateMutationResult = ContentRowMutationResult & {
  duplicated?: ContentDuplicatePayload;
};

export const duplicateContentInBrowser = async ({
  id,
  input = {},
  target,
}: ContentRowMutationArgs & {
  input?: ContentDuplicateInput;
}): Promise<ContentDuplicateMutationResult> => {
  const { response, result } = await mutate({
    body: input,
    method: "post",
    path: `/${id}/duplicate`,
    target,
  });
  if (!response) return result;

  const duplicated = (await response.json()) as ContentDuplicatePayload;

  return { ...result, duplicated, id: duplicated.id };
};

export const setContentVisibilityInBrowser = async ({
  action,
  expectedVersion,
  id,
  target,
}: ContentRowMutationArgs & {
  action: ContentVisibilityAction;
  expectedVersion?: number;
}): Promise<ContentRowMutationResult> =>
  (
    await mutate({
      ...(expectedVersion === undefined ? {} : { body: { expectedVersion } }),
      method: "post",
      path: `/${id}/${action}`,
      target,
    })
  ).result;

/**
 * Deletes one record. An editorial type's route requires `expectedVersion`; a
 * mismatch is a `409` carrying `CONTENT_VERSION_CONFLICT`.
 */
export const deleteContentInBrowser = async ({
  editorial,
  id,
  target,
  version,
  warnIfLinked,
}: ContentRowMutationArgs & {
  warnIfLinked?: boolean;
  /** Whether this content type's delete route takes a precondition at all. */
  editorial: boolean;
  version?: number;
}): Promise<ContentRowMutationResult> =>
  (
    await mutate({
      ...(editorial ? { body: { expectedVersion: version } } : {}),
      method: "delete",
      ...(warnIfLinked ? { query: { warnIfLinked: "1" } } : {}),
      path: `/${id}`,
      target,
    })
  ).result;

export type ContentMoveMutationResult = ContentRowMutationResult & {
  /** `false` when the record was already filed where it was moved to. */
  changed?: boolean;
};

/**
 * Files one record under another container or category (`move.field`).
 * `expectedVersion` guards an editorial record the same way a delete does.
 */
export const moveContentInBrowser = async ({
  expectedVersion,
  id,
  target,
  to,
}: ContentRowMutationArgs & {
  expectedVersion?: number;
  to: ContentId;
}): Promise<ContentMoveMutationResult> => {
  const { response, result } = await mutate({
    body: {
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
      to,
    },
    method: "post",
    path: `/${id}/move`,
    target,
  });
  if (!response) return result;

  const { changed } = (await response.json()) as { changed: boolean };

  return { ...result, changed };
};
