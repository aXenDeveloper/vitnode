import type { AnyContentTypeDefinition } from "@vitnode/api/content/types";

import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";

import { RECORD_STALE_TIME } from "@/lib/query-freshness";

import type { ContentApiTarget } from "./content-request";

import { contentOptionsQueryRoot } from "./content-query";
import { contentApiFetch, readContentApiJson } from "./content-request";

export interface ContentRequiredRelation {
  field: string;
  targetContentTypeId: string;
}

/**
 * Relations a new record cannot be saved without: a required to-one, or a
 * to-many with a `min`. A self-relation and a container relation are left out -
 * the first can never have a target before the first record, the second is
 * filled in from the container the record is created in.
 */
export const contentRequiredRelations = (
  definition: AnyContentTypeDefinition,
): ContentRequiredRelation[] =>
  Object.entries(definition.fields).flatMap(([field, value]) => {
    if (value.kind !== "relation" || value.self || value.container) return [];

    const required = value.multiple ? (value.min ?? 0) > 0 : value.required;

    return required ? [{ field, targetContentTypeId: value.target().id }] : [];
  });

const zodOptionsPage = z.object({ items: z.array(z.unknown()) });

/**
 * Whether a required relation has anything to pick - universal, so a list
 * loader can answer it during SSR and the create button renders disabled from
 * the first paint.
 *
 * Keyed under the target's options root: creating or deleting a target record
 * removes it with the rest of that target's pickers.
 */
export const contentRelationAvailableQuery = ({
  contentTypeId,
  relation,
  target,
}: {
  contentTypeId: string;
  relation: ContentRequiredRelation;
  target: ContentApiTarget;
}) =>
  queryOptions({
    queryFn: async ({ signal }) => {
      const page = await readContentApiJson(
        await contentApiFetch(
          {
            method: "get",
            path: `/options/${encodeURIComponent(relation.field)}`,
            query: { search: "" },
            target,
          },
          { signal },
        ),
        {
          describe: `Options for "${relation.field}" of ${contentTypeId}`,
          schema: zodOptionsPage,
        },
      );

      return page.items.length > 0;
    },
    queryKey: [
      ...contentOptionsQueryRoot(relation.targetContentTypeId),
      "available",
      contentTypeId,
      relation.field,
    ],
    retry: false,
    staleTime: RECORD_STALE_TIME,
  });
