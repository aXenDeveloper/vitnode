import type { QueryClient } from "@tanstack/react-query";

import type { ContentEditorialTransport } from "@/views/admin/views/content/actions/editorial-transport";
import type { ContentApiTarget } from "@/views/admin/views/content/content-request";

import { contentFrontendRegistry } from "@/content/index";
import {
  cancelContentScheduleInBrowser,
  createContentPreviewInBrowser,
  getContentRevisionInBrowser,
  listContentRevisionsInBrowser,
  listContentSchedulesInBrowser,
  loadContentLivePreviewPeopleInBrowser,
  readContentDeliveryInBrowser,
  restoreContentRevisionInBrowser,
  scheduleContentInBrowser,
} from "@/views/admin/views/content/actions/editorial-api";
import { invalidateContentSchedules } from "@/views/admin/views/content/lib/invalidate";

import { contentApiTarget, invalidateContentAfterWrite } from "../query";

const targetFor = (contentTypeId: string): ContentApiTarget => {
  const entry = contentFrontendRegistry().byId(contentTypeId);

  if (!entry) throw new Error(`Unknown content type "${contentTypeId}".`);

  return contentApiTarget(entry.definition, entry.pluginId);
};

export const contentEditorialTransport = (
  queryClient: QueryClient,
): ContentEditorialTransport => ({
  cancelSchedule: async (contentTypeId, itemId, scheduleId) =>
    await cancelContentScheduleInBrowser(
      targetFor(contentTypeId),
      itemId,
      scheduleId,
    ),

  createPreview: async (contentTypeId, itemId, locale) =>
    await createContentPreviewInBrowser(
      targetFor(contentTypeId),
      itemId,
      locale,
    ),

  getRevision: async (contentTypeId, itemId, revisionId, locale) =>
    await getContentRevisionInBrowser(
      targetFor(contentTypeId),
      itemId,
      revisionId,
      locale,
    ),

  livePreviewPeople: async (contentTypeId, ids) =>
    await loadContentLivePreviewPeopleInBrowser(targetFor(contentTypeId), ids),

  listRevisions: async (contentTypeId, itemId, cursor, locale) =>
    await listContentRevisionsInBrowser(
      targetFor(contentTypeId),
      itemId,
      cursor,
      locale,
    ),

  listSchedules: async (contentTypeId, itemId) =>
    await listContentSchedulesInBrowser(targetFor(contentTypeId), itemId),

  readDelivery: async (contentTypeId, itemId, locale) =>
    await readContentDeliveryInBrowser(
      targetFor(contentTypeId),
      itemId,
      locale,
    ),

  restoreRevision: async (
    contentTypeId,
    itemId,
    revisionId,
    expectedVersion,
    locale,
  ) =>
    await restoreContentRevisionInBrowser(
      targetFor(contentTypeId),
      itemId,
      revisionId,
      expectedVersion,
      locale,
    ),

  schedule: async (contentTypeId, itemId, action, scheduledFor) =>
    await scheduleContentInBrowser(
      targetFor(contentTypeId),
      itemId,
      action,
      scheduledFor,
    ),

  settled: async ({ contentTypeId, itemId, scope }) => {
    if (scope === "schedules") {
      await invalidateContentSchedules(queryClient, contentTypeId, itemId);

      return;
    }

    await invalidateContentAfterWrite(queryClient, { contentTypeId, itemId });
  },
});
