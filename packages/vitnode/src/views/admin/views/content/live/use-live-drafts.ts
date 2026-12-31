import type { ContentDrafts } from "@vitnode/api/content/live/http";

import React from "react";

import type { ContentFormSpec } from "@/content/admin/spec";

import type { ContentRow } from "../content-mutation";
import type { ContentLiveSession } from "./use-session";

import { useContentFormTransport } from "../form/transport";
import { contentDraftMovedReferences, mergeContentDraft } from "./values";

/**
 * The drafts stored for a record: read once before the editor opens, then kept
 * up to date with what others save.
 */
export const useLiveDrafts = ({
  row,
  session: { onCommitted, onDraft, readDrafts },
  spec,
}: {
  row: ContentRow;
  session: ContentLiveSession;
  spec: ContentFormSpec;
}) => {
  const transport = useContentFormTransport();
  const contentTypeId = spec.contentTypeId;
  const [opening, setOpening] = React.useState<
    undefined | { drafts: ContentDrafts | null; labels: Record<string, string> }
  >(undefined);
  const [drafts, setDrafts] = React.useState<ContentDrafts | null>(null);

  const draftsRef = React.useRef(drafts);
  React.useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);

  const load = async (base: ContentRow) => {
    const read = await readDrafts();
    const moved = contentDraftMovedReferences(spec, base, read);
    const found = await Promise.all(
      moved.map(async ({ field, id }) => {
        const [option] = await transport
          .loadOptions(contentTypeId, field, "", [id])
          .catch((error: unknown) => {
            // The field falls back to the id; the editor must still open.
            // oxlint-disable-next-line no-console
            console.error(error);

            return [];
          });

        return option ? ([[field, option.label]] as const) : [];
      }),
    );

    return { labels: Object.fromEntries(found.flat()), read };
  };
  const loadOpening = React.useEffectEvent(async () => await load(row));

  React.useEffect(() => {
    let active = true;

    void loadOpening().then(result => {
      if (!active) return;
      setOpening({ drafts: result.read, labels: result.labels });
      setDrafts(result.read);
    });

    return () => {
      active = false;
    };
  }, []);

  React.useEffect(
    () =>
      onDraft(event => {
        setDrafts(current => mergeContentDraft(current, event));
      }),
    [onDraft],
  );

  const reloadDrafts = React.useCallback(async () => {
    const read = await readDrafts();
    if (read) setDrafts(read);
  }, [readDrafts]);

  React.useEffect(
    () =>
      onCommitted(() => {
        void reloadDrafts();
      }),
    [onCommitted, reloadDrafts],
  );

  return {
    drafts,
    draftsRef,
    load,
    opening,
    reloadDrafts,
    setDrafts,
    setOpening,
  };
};

export type LiveDrafts = ReturnType<typeof useLiveDrafts>;
