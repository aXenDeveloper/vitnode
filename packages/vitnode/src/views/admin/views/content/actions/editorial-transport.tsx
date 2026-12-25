import type { ContentId } from "@vitnode/api/content/ids";
import type { ContentPublicPerson } from "@vitnode/api/content/public-person";
import type {
  ContentAnyRevisionSnapshot,
  ContentRevisionDetail,
} from "@vitnode/api/content/revisions";
import type { ContentScheduleAction } from "@vitnode/api/content/schedules";

import React from "react";

import type { ContentMutationResult } from "../content-mutation";
import type {
  ContentDeliveryPanelResult,
  ContentPreviewResult,
  ContentRevisionPageResult,
  ContentScheduleListResult,
} from "./editorial-api";

export type ContentEditorialWriteScope = "record" | "schedules";

export interface ContentEditorialSettled {
  contentTypeId: string;
  itemId: ContentId;
  scope: ContentEditorialWriteScope;
}

export interface ContentEditorialTransport {
  /** Cancels one pending schedule. Already-run schedules cannot be cancelled. */
  cancelSchedule: (
    contentTypeId: string,
    itemId: ContentId,
    scheduleId: number,
  ) => Promise<ContentMutationResult>;

  createPreview: (
    contentTypeId: string,
    itemId: ContentId,
    locale?: string,
  ) => Promise<ContentPreviewResult>;
  /** One revision's snapshot, read when a row is expanded and not before. */
  getRevision: (
    contentTypeId: string,
    itemId: ContentId,
    revisionId: number,
    locale?: string,
  ) => Promise<{
    error?: string;
    revision?: ContentRevisionDetail<ContentAnyRevisionSnapshot>;
  }>;

  listRevisions: (
    contentTypeId: string,
    itemId: ContentId,
    cursor?: number,
    locale?: string,
  ) => Promise<ContentRevisionPageResult>;
  /** Every schedule on one record, and whether anything will run them. */
  listSchedules: (
    contentTypeId: string,
    itemId: ContentId,
  ) => Promise<ContentScheduleListResult>;

  /** Public summaries of these users, for a live preview of unsaved authors. */
  livePreviewPeople: (
    contentTypeId: string,
    ids: readonly number[],
  ) => Promise<ContentPublicPerson[]>;

  readDelivery: (
    contentTypeId: string,
    itemId: ContentId,
    locale?: string,
  ) => Promise<ContentDeliveryPanelResult>;

  restoreRevision: (
    contentTypeId: string,
    itemId: ContentId,
    revisionId: number,
    expectedVersion: number,
    locale?: string,
  ) => Promise<ContentMutationResult>;
  /** Books a publication or an unpublication for a moment in the future. */
  schedule: (
    contentTypeId: string,
    itemId: ContentId,
    action: ContentScheduleAction,
    scheduledFor: string,
  ) => Promise<ContentMutationResult>;

  settled: (args: ContentEditorialSettled) => Promise<void> | void;
}

const ContentEditorialTransportContext =
  React.createContext<ContentEditorialTransport | null>(null);

export const ContentEditorialTransportProvider = ({
  children,
  value,
}: {
  children: React.ReactNode;
  value: ContentEditorialTransport;
}) => (
  <ContentEditorialTransportContext.Provider value={value}>
    {children}
  </ContentEditorialTransportContext.Provider>
);

export const CONTENT_EDITORIAL_TRANSPORT_MISSING =
  "A Content Engine editorial panel must be rendered inside a ContentEditorialTransportProvider. A TanStack Start route mounts one in ContentEditorialHost.";

export const useContentEditorialTransport = (): ContentEditorialTransport => {
  const transport = React.use(ContentEditorialTransportContext);

  if (!transport) throw new Error(CONTENT_EDITORIAL_TRANSPORT_MISSING);

  return transport;
};
