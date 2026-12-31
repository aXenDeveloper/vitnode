import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ContentFormSpec } from "@/content/admin/spec";

import type { ContentRow, TranslationRow } from "../content-mutation";
import type { DraftAutosave } from "./use-draft-autosave";
import type { LiveDrafts } from "./use-live-drafts";
import type { ContentLiveResetReason, ContentLiveSession } from "./use-session";

import { useContentFormNavigation } from "../form/navigation";
import { useContentFormTransport } from "../form/transport";

export interface Reloaded {
  for: ContentRow;
  row: ContentRow;
  translations: readonly TranslationRow[];
}

const OWN_DISCARD_ECHO_MS = 5_000;

/**
 * Starts the editor over from the stored record when the draft is discarded,
 * here or by someone else, or the record changes under it.
 */
export const useLiveReset = ({
  autosave,
  data,
  drafts,
  onReloaded,
  session,
  spec,
  translations,
}: {
  autosave: DraftAutosave;
  data: ContentRow;
  drafts: LiveDrafts;
  onReloaded: (reloaded: Reloaded) => void;
  session: ContentLiveSession;
  spec: ContentFormSpec;
  translations: readonly TranslationRow[];
}) => {
  const t = useTranslations("core.content.live");
  const transport = useContentFormTransport();
  const { refresh } = useContentFormNavigation();
  const contentTypeId = spec.contentTypeId;
  const itemId = data.id;
  const [failedReset, setFailedReset] = React.useState<null | {
    own: boolean;
    reason: ContentLiveResetReason;
    retrying: boolean;
  }>(null);
  const [generation, setGeneration] = React.useState(0);
  const ownDiscardRef = React.useRef<"handled" | "idle" | "pending">("idle");

  const reset = async (reason: ContentLiveResetReason, own: boolean) => {
    autosave.dropPending();

    if (reason === "deleted") {
      toast.warning(t("reset.deleted.title"), {
        description: t("reset.deleted.desc"),
      });
      refresh();

      return;
    }

    const [fresh, list] = await Promise.all([
      transport.reloadRow(contentTypeId, itemId),
      spec.defaultLocale === null
        ? Promise.resolve({ edges: [...translations], error: undefined })
        : transport.listTranslations(contentTypeId, itemId),
    ]);
    if (!fresh.row || list.error !== undefined) {
      setFailedReset({ own, reason, retrying: false });

      return;
    }

    const next = { ...data, ...fresh.row };
    const { labels, read } = await drafts.load(next);

    onReloaded({ for: data, row: next, translations: list.edges });
    drafts.setOpening({ drafts: read, labels });
    drafts.setDrafts(read);
    autosave.resetStatus();
    setFailedReset(null);
    setGeneration(current => current + 1);
    if (own) {
      toast.success(t("reset.discarded_own.title"), {
        description: t("reset.discarded_own.desc"),
      });
    } else {
      toast.info(t(`reset.${reason}.title`), {
        description: t(`reset.${reason}.desc`),
      });
    }
    refresh();
  };
  const onSessionReset = React.useEffectEvent(reset);

  const discard = async (): Promise<boolean> => {
    autosave.dropPending();
    ownDiscardRef.current = "pending";

    const result = await transport.discardDraft(contentTypeId, itemId);
    if (result.error !== undefined) {
      ownDiscardRef.current = "idle";
      toast.error(t("status.discard_failed"));

      return false;
    }

    if (ownDiscardRef.current === "pending") session.resetLocally("discarded");
    window.setTimeout(() => {
      ownDiscardRef.current = "idle";
    }, OWN_DISCARD_ECHO_MS);

    return true;
  };

  const { onReset } = session;
  React.useEffect(
    () =>
      onReset(reason => {
        const own = reason === "discarded" && ownDiscardRef.current !== "idle";
        if (own && ownDiscardRef.current === "handled") return;
        if (own) ownDiscardRef.current = "handled";
        void onSessionReset(reason, own);
      }),
    [onReset],
  );

  const retry = () => {
    if (failedReset === null) return;

    const { own, reason } = failedReset;
    setFailedReset({ own, reason, retrying: true });
    void reset(reason, own);
  };

  return { discard, failedReset, generation, retry };
};
