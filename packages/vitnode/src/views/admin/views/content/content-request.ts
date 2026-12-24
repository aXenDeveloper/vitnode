import type { z } from "zod";

import type { RawApiFetchArgs } from "@/lib/fetcher/raw";

import { rawFetcher } from "@/tanstack/fetcher";
import { AdminRequestError } from "@/views/admin/admin-request";

/** Which generated module a request is for. */
export interface ContentApiTarget {
  /** `definition.permissionModule` - the module name under `content/`. */
  permissionModule: string;
  /** The plugin that registered the content type. */
  pluginId: string;
}

export interface ContentApiRequest {
  body?: unknown;
  method: "delete" | "get" | "post" | "put";
  /** Route path within the content module - `/`, `/{id}`, `/{id}/revisions`. */
  path?: string;
  query?: Record<string, string | string[] | undefined>;
  target: ContentApiTarget;
}

export const contentApiFetchArgs = ({
  body,
  method,
  path = "/",
  query,
  target,
}: ContentApiRequest): RawApiFetchArgs => ({
  body,
  method,
  module: `content/${target.permissionModule}`,
  path,
  pluginId: target.pluginId,
  prefixPath: "/admin",
  query,
});

export const contentApiFetch: ContentApiFetch = async (
  request,
  { signal } = {},
) => await rawFetcher({ ...contentApiFetchArgs(request), options: { signal } });

/**
 * How one content request is carried.
 *
 * `signal` cancels a read: the abort rejects, so it cannot be mistaken for a
 * refusal or an empty list. Writes never pass one - a cancelled write leaves the
 * server's state unknown and the cache un-invalidated.
 */
export type ContentApiFetch = (
  request: ContentApiRequest,
  options?: { signal?: AbortSignal },
) => Promise<Response>;

/** A request paired with what it was for, so a failure can say. */
export interface ContentApiRead<TSchema extends z.ZodType> {
  /** What this read was, in words, for an error message somebody has to act on. */
  describe: string;
  schema: TSchema;
}

/**
 * The response, parsed - or a thrown {@link AdminRequestError}.
 *
 * It throws because a query function has to reject: a failure cached as a value
 * would render as a content type with no records. A schema mismatch throws too -
 * the installed plugin and the running API disagree about the type's shape.
 */
export const readContentApiJson = async <TSchema extends z.ZodType>(
  response: Response,
  { describe, schema }: ContentApiRead<TSchema>,
): Promise<z.infer<TSchema>> => {
  if (!response.ok) {
    throw new AdminRequestError(
      response.status,
      describe,
      await response.text(),
    );
  }

  const parsed = schema.safeParse(await response.json());

  if (!parsed.success) {
    throw new AdminRequestError(
      response.status,
      describe,
      "the API returned a response this content type does not describe",
    );
  }

  return parsed.data;
};
