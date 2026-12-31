import type { ContentDrafts } from "@vitnode/api/content/live/http";

import React from "react";

import type { ContentFormSpec } from "@/content/admin/spec";

import type { ContentRow, TranslationRow } from "../content-mutation";
import type { ContentLiveContextValue } from "./context";
import type { Reloaded } from "./use-live-reset";

import { ContentTranslationsError } from "../form/translations-error";
import { ContentLiveContext } from "./context";
import { createContentRichTextRegistry } from "./rich-text";
import { useDraftAutosave } from "./use-draft-autosave";
import { useLiveDrafts } from "./use-live-drafts";
import { useLiveReset } from "./use-live-reset";
import { useContentLiveSession } from "./use-session";
import {
  contentDraftDiffers,
  contentDraftUpdatedAt,
  laterContentTime,
} from "./values";

export interface ContentLiveFormState {
  drafts: ContentDrafts | null;
  labels: Record<string, string>;
  row: ContentRow;
  translations: readonly TranslationRow[];
}

export const ContentLiveRoot = ({
  children,
  data,
  fallback,
  spec,
  translations,
}: {
  children: (state: ContentLiveFormState) => React.ReactNode;
  data: ContentRow;
  fallback: React.ReactNode;
  spec: ContentFormSpec;
  translations: readonly TranslationRow[];
}) => {
  const contentTypeId = spec.contentTypeId;
  const itemId = data.id;
  const session = useContentLiveSession({
    contentTypeId,
    itemId,
    locale: spec.defaultLocale,
  });

  const [coEditing, setCoEditing] = React.useState(false);
  if (session.live && !coEditing) setCoEditing(true);
  const [richText] = React.useState(createContentRichTextRegistry);

  const [reloaded, setReloaded] = React.useState<null | Reloaded>(null);
  const row = reloaded?.for === data ? reloaded.row : data;
  const rows = reloaded?.for === data ? reloaded.translations : translations;

  // Their effects run in this order: the drafts, then the autosave, then the
  // reset that throws both away.
  const stored = useLiveDrafts({ row, session, spec });
  const autosave = useDraftAutosave({ contentTypeId, drafts: stored, itemId });
  const { discard, failedReset, generation, retry } = useLiveReset({
    autosave,
    data,
    drafts: stored,
    onReloaded: setReloaded,
    session,
    spec,
    translations: rows,
  });
  const { drafts, opening, reloadDrafts } = stored;
  const { flush, queue, status } = autosave;

  if (failedReset !== null) {
    return (
      <ContentTranslationsError
        isRetrying={failedReset.retrying}
        onRetry={retry}
      />
    );
  }

  if (opening === undefined) return <>{fallback}</>;

  const value: ContentLiveContextValue = {
    autosave: { flush, queue },
    coEditing,
    discard,
    itemId,
    locale: spec.defaultLocale,
    reloadDrafts,
    richText,
    session,
    spec,
    status: {
      ...status,
      dirty: contentDraftDiffers(row, rows, drafts),
      savedAt: laterContentTime(status.savedAt, contentDraftUpdatedAt(drafts)),
    },
  };

  return (
    // `session` and `status` are new on every render, so a memoized value
    // would be too.
    // react-doctor-disable-next-line react-doctor/context-provider-value-from-unmemoized-local-literal
    <ContentLiveContext value={value}>
      <React.Fragment key={generation}>
        {children({ ...opening, row, translations: rows })}
      </React.Fragment>
    </ContentLiveContext>
  );
};
