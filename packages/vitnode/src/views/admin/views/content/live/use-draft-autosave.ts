import type { ContentId } from "@vitnode/api/content/ids";

import { CONTENT_DRAFT_AUTOSAVE_MS } from "@vitnode/api/content/live/protocol";
import React from "react";

import type { ContentLiveAutosaveStatus } from "./context";
import type { LiveDrafts } from "./use-live-drafts";

import { useContentFormTransport } from "../form/transport";
import { contentDraftValue, mergeContentDraft } from "./values";

interface PendingValue {
  field: string;
  locale: null | string;
  value: unknown;
}

const pendingKey = (field: string, locale: null | string): string =>
  `${locale ?? ""}\u0000${field}`;

const IDLE: ContentLiveAutosaveStatus = {
  dirty: false,
  failed: false,
  savedAt: null,
  saving: false,
};

/** Saves what is typed as a draft: after a pause, one save at a time. */
export const useDraftAutosave = ({
  contentTypeId,
  drafts: { draftsRef, setDrafts },
  itemId,
}: {
  contentTypeId: string;
  drafts: LiveDrafts;
  itemId: ContentId;
}) => {
  const transport = useContentFormTransport();
  const [status, setStatus] =
    React.useState<Omit<ContentLiveAutosaveStatus, "dirty">>(IDLE);

  const pendingRef = React.useRef(new Map<string, PendingValue>());
  const timerRef = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const chainRef = React.useRef<Promise<void>>(undefined);
  const savingRef = React.useRef(false);
  const discardsRef = React.useRef(0);

  const dropPending = () => {
    pendingRef.current.clear();
    clearTimeout(timerRef.current);
    discardsRef.current += 1;
  };

  const saveNow = React.useCallback(async () => {
    clearTimeout(timerRef.current);
    timerRef.current = undefined;

    const batch = [...pendingRef.current.values()];
    pendingRef.current.clear();
    if (batch.length === 0) return;

    const byLocale = new Map<null | string, Record<string, unknown>>();
    for (const { field, locale, value } of batch) {
      byLocale.set(locale, { ...byLocale.get(locale), [field]: value });
    }

    setStatus(current => ({ ...current, saving: true }));
    savingRef.current = true;
    const discards = discardsRef.current;
    let failed = false;
    let savedAt: null | string = null;

    for (const [locale, values] of byLocale) {
      // In turn: the last answer is the time the record was saved at, and a
      // discard in between has to stop what failed from going out again.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      const result = await transport.saveDraft(contentTypeId, itemId, {
        locale,
        values,
      });

      if (result.updatedAt === undefined) {
        failed = true;
        // Goes out with the next save. A refused field would be refused again,
        // and hold back the ones sent with it.
        if (discards === discardsRef.current) {
          const refused = new Set(result.rejection?.fields);
          for (const [field, value] of Object.entries(values)) {
            const key = pendingKey(field, locale);
            if (pendingRef.current.has(key) || refused.has(field)) {
              continue;
            }
            pendingRef.current.set(key, { field, locale, value });
          }
        }
        continue;
      }

      const event = {
        by: null,
        locale,
        updatedAt: result.updatedAt,
        values,
      };
      savedAt = result.updatedAt;
      draftsRef.current = mergeContentDraft(draftsRef.current, event);
      setDrafts(current => mergeContentDraft(current, event));
    }
    savingRef.current = false;

    setStatus(current => ({
      failed,
      saving: false,
      savedAt: savedAt ?? current.savedAt,
    }));
  }, [contentTypeId, draftsRef, itemId, setDrafts, transport]);

  const flush = React.useCallback(async () => {
    chainRef.current = (chainRef.current ?? Promise.resolve()).then(
      saveNow,
      saveNow,
    );
    await chainRef.current;
  }, [saveNow]);

  const queue = React.useCallback(
    (field: string, locale: null | string, value: unknown) => {
      const key = pendingKey(field, locale);
      const stored = contentDraftValue(draftsRef.current, field, locale);

      // While a save is on its way, `stored` is about to be replaced by it.
      if (
        !savingRef.current &&
        stored &&
        JSON.stringify(stored.value) === JSON.stringify(value)
      ) {
        pendingRef.current.delete(key);
        if (pendingRef.current.size === 0) {
          setStatus(current => ({ ...current, failed: false }));
        }

        return;
      }

      pendingRef.current.set(key, { field, locale, value });
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        void flush();
      }, CONTENT_DRAFT_AUTOSAVE_MS);
    },
    [draftsRef, flush],
  );

  React.useEffect(
    () => () => {
      void flush();
    },
    [flush],
  );

  return {
    dropPending,
    flush,
    queue,
    resetStatus: () => {
      setStatus(IDLE);
    },
    status,
  };
};

export type DraftAutosave = ReturnType<typeof useDraftAutosave>;
