import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentPublicPerson } from "@vitnode/api/content/public-person";
import type {
  ContentAnyRevisionSnapshot,
  ContentRevisionDetail,
  ContentRevisionMeta,
} from "@vitnode/api/content/revisions";
import type {
  ContentSchedule,
  ContentScheduleAction,
} from "@vitnode/api/content/schedules";

import { contentAnyIdSchema } from "@vitnode/api/content/ids";
import { zodContentPublicPerson } from "@vitnode/api/content/public-person";
import { z } from "zod";

import type { ContentMutationResult } from "../content-mutation";
import type { ContentApiTarget } from "../content-request";

import {
  contentFailureResult,
  contentVersionOf,
  contentWriteSucceeded,
  sendContentApiRequest,
} from "../lib/api-result";

const zodRevisionList = z.object({
  edges: z.array(z.object({ id: z.number() }).loose()),
  pageInfo: z.object({
    endCursor: z.number().nullable(),
    hasNextPage: z.boolean(),
  }),
});

const zodRevision = z.object({ id: z.number() }).loose();

const zodRow = z.union([
  z.object({ id: contentAnyIdSchema }).loose(),
  z.object({ itemId: contentAnyIdSchema, locale: z.string() }).loose(),
]);

const historyPath = (id: ContentId, locale?: string) =>
  locale
    ? `/${id}/translations/${encodeURIComponent(locale)}/revisions`
    : `/${id}/revisions`;

const zodRestoreResult = z.object({ changed: z.boolean(), row: zodRow });

const zodPreview = z.object({
  expiresAt: z.string(),
  revisionId: z.number(),
  token: z.string(),
  url: z.string(),
  version: z.number(),
});

const zodLivePreviewPeople = z.object({
  items: z.array(zodContentPublicPerson),
});

const zodScheduleList = z.object({
  edges: z.array(z.object({ id: z.number() }).loose()),
  hasCronAdapter: z.boolean(),
});

const zodDeliveryEntry = z.object({
  createdAt: z.coerce.date(),
  path: z.string(),
  /** `null` while this is the record's current address. */
  retiredAt: z.coerce.date().nullable(),
  slug: z.string(),
});

const zodDelivery = z.object({
  canonicalPath: z.string().nullable(),
  history: z.array(zodDeliveryEntry),
  isPublic: z.boolean(),
  locale: z.string().nullable(),
});

export type ContentDeliveryPanelData = z.infer<typeof zodDelivery>;

export interface ContentDeliveryPanelResult {
  data?: ContentDeliveryPanelData;
  error?: string;
}

export interface ContentRevisionPageResult {
  edges: ContentRevisionMeta[];
  error?: string;
  pageInfo: { endCursor: null | number; hasNextPage: boolean };
}

export interface ContentPreviewLink {
  expiresAt: string;
  revisionId: number;
  url: string;
  version: number;
}

export interface ContentPreviewResult {
  error?: string;
  preview?: ContentPreviewLink;
  status?: number;
}

export interface ContentScheduleListResult {
  edges: ContentSchedule[];
  error?: string;
  hasCronAdapter: boolean;
}

const EMPTY_PAGE_INFO = { endCursor: null, hasNextPage: false } as const;

export const listContentRevisionsInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
  cursor?: number,
  locale?: string,
): Promise<ContentRevisionPageResult> => {
  const result = await sendContentApiRequest(
    {
      method: "get",
      path: historyPath(id, locale),
      ...(cursor === undefined ? {} : { query: { cursor: String(cursor) } }),
      target,
    },
    zodRevisionList,
  );

  if (!contentWriteSucceeded(result, 200) || !result.data) {
    return { edges: [], error: result.error ?? "", pageInfo: EMPTY_PAGE_INFO };
  }

  return {
    edges: result.data.edges as unknown as ContentRevisionMeta[],
    pageInfo: result.data.pageInfo,
  };
};

export const getContentRevisionInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
  revisionId: number,
  locale?: string,
): Promise<{
  error?: string;
  revision?: ContentRevisionDetail<ContentAnyRevisionSnapshot>;
}> => {
  const result = await sendContentApiRequest(
    { method: "get", path: `${historyPath(id, locale)}/${revisionId}`, target },
    zodRevision,
  );

  if (!contentWriteSucceeded(result, 200) || !result.data) {
    return { error: result.error ?? "" };
  }

  return {
    revision:
      result.data as unknown as ContentRevisionDetail<ContentAnyRevisionSnapshot>,
  };
};

/**
 * Restores one revision, and reports the version the record now holds: the
 * history dialog stays open, and its next restore needs the new precondition.
 */
export const restoreContentRevisionInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
  revisionId: number,
  expectedVersion: number,
  locale?: string,
): Promise<ContentMutationResult> => {
  const result = await sendContentApiRequest(
    {
      body: { expectedVersion },
      method: "post",
      path: `${historyPath(id, locale)}/${revisionId}/restore`,
      target,
    },
    zodRestoreResult,
  );

  if (!contentWriteSucceeded(result, 200)) return contentFailureResult(result);

  return {
    unchanged: result.data?.changed === false,
    version: contentVersionOf(result.data?.row),
  };
};

/**
 * Mints a preview link, on the click and never cached: its token is a
 * short-lived bearer credential for an unpublished record. The server builds the
 * `url`, since only it knows which page can show the preview.
 */
export const createContentPreviewInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
  locale?: string,
): Promise<ContentPreviewResult> => {
  const result = await sendContentApiRequest(
    {
      method: "post",
      path:
        locale === undefined
          ? `/${id}/preview`
          : `/${id}/translations/${encodeURIComponent(locale)}/preview`,
      target,
    },
    zodPreview,
  );

  if (!contentWriteSucceeded(result, 200) || !result.data) {
    return { error: result.error ?? "", status: result.status };
  }

  const { expiresAt, revisionId, url, version } = result.data;

  // The token itself is deliberately not returned: it is already inside `url`,
  // and a second copy is a second thing to leak.
  return { preview: { expiresAt, revisionId, url, version } };
};

export const loadContentLivePreviewPeopleInBrowser = async (
  target: ContentApiTarget,
  ids: readonly number[],
): Promise<ContentPublicPerson[]> => {
  if (ids.length === 0) return [];

  const result = await sendContentApiRequest(
    {
      method: "get",
      path: "/live-preview/people",
      query: { ids: ids.join(",") },
      target,
    },
    zodLivePreviewPeople,
  );

  if (!contentWriteSucceeded(result, 200) || !result.data) {
    throw new Error(result.error ?? "");
  }

  return result.data.items;
};

export const listContentSchedulesInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
): Promise<ContentScheduleListResult> => {
  const result = await sendContentApiRequest(
    { method: "get", path: `/${id}/schedules`, target },
    zodScheduleList,
  );

  if (!contentWriteSucceeded(result, 200) || !result.data) {
    // `true` on purpose: `false` warns that nothing will run the schedules, which
    // a failed read does not show.
    return { edges: [], error: result.error ?? "", hasCronAdapter: true };
  }

  return {
    edges: result.data.edges as unknown as ContentSchedule[],
    hasCronAdapter: result.data.hasCronAdapter,
  };
};

/**
 * Books a publication or an unpublication for later. The public cache expires
 * when the transition fires, over the revalidation bridge.
 */
export const scheduleContentInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
  action: ContentScheduleAction,
  scheduledFor: string,
): Promise<ContentMutationResult> => {
  const result = await sendContentApiRequest(
    {
      body: { action, scheduledFor },
      method: "post",
      path: `/${id}/schedule`,
      target,
    },
    z.object({ id: z.number() }),
  );

  if (!contentWriteSucceeded(result, 200)) return contentFailureResult(result);

  return {};
};

export const cancelContentScheduleInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
  scheduleId: number,
): Promise<ContentMutationResult> => {
  const result = await sendContentApiRequest(
    {
      method: "post",
      path: `/${id}/schedule/${scheduleId}/cancel`,
      target,
    },
    z.object({ cancelled: z.boolean() }),
  );

  if (!contentWriteSucceeded(result, 200)) return contentFailureResult(result);

  return {};
};

/**
 * Reads one record's delivery state. `locale` is the content translation's, not
 * the interface language - see `contentDeliveryRequestLocale` in
 * `./delivery-model.ts`.
 */
export const readContentDeliveryInBrowser = async (
  target: ContentApiTarget,
  id: ContentId,
  locale?: string,
): Promise<ContentDeliveryPanelResult> => {
  const result = await sendContentApiRequest(
    {
      method: "get",
      path: `/${id}/delivery`,
      ...(locale === undefined ? {} : { query: { locale } }),
      target,
    },
    zodDelivery,
  );

  if (!contentWriteSucceeded(result, 200) || !result.data) {
    return { error: result.error ?? "" };
  }

  return { data: result.data };
};
