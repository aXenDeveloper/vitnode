import { ArrowsClockwiseIcon, FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { AutoFormStickyFooter } from "@/components/form/auto-form-sticky-footer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface RevisionedData {
  revision: number;
  updatedAt: null | React.ComponentProps<typeof DateFormat>["date"];
  updatedBy: null | { name: string };
}

type RevisionedNamespace = "admin.system.general" | "admin.system.navigation";

/**
 * The saved data a draft was started from. Background refetches never replace
 * it, so a draft is not lost to someone else's save.
 */
export const useRevisionedDraft = <TData extends RevisionedData>(
  data: TData,
  onReload: () => Promise<TData | undefined>,
) => {
  const [base, setBase] = React.useState(data);
  const [justSaved, setJustSaved] = React.useState(false);
  const [conflict, setConflict] = React.useState(false);
  const [isReloading, setIsReloading] = React.useState(false);

  /** Drops the draft and starts over from `fresh`. */
  const restart = (fresh: TData) => {
    setBase(fresh);
    setConflict(false);
    setJustSaved(false);
  };

  return {
    base,
    conflict,
    isReloading,
    justSaved,
    markConflict: () => setConflict(true),
    /** Continues from what was just saved, then reads who saved it and when. */
    markSaved: (saved: Partial<TData> & { revision: number }) => {
      setBase(current => ({ ...current, ...saved }));
      setConflict(false);
      setJustSaved(true);
      void onReload().then(fresh => {
        if (fresh?.revision === saved.revision) setBase(fresh);
      });
    },
    newer: data.revision > base.revision,
    reload: async () => {
      setIsReloading(true);
      try {
        const fresh = await onReload();
        if (fresh) restart(fresh);
      } finally {
        setIsReloading(false);
      }
    },
    takeNewer: () => restart(data),
  };
};

type RevisionedDraft = ReturnType<typeof useRevisionedDraft<RevisionedData>>;

/** Why the draft may be out of date, with a reload. */
export const RevisionAlert = ({
  draft: { conflict, isReloading, newer, reload, takeNewer },
  namespace,
}: {
  draft: Pick<
    RevisionedDraft,
    "conflict" | "isReloading" | "newer" | "reload" | "takeNewer"
  >;
  namespace: RevisionedNamespace;
}) => {
  const t = useTranslations(namespace);
  if (!conflict && !newer) return null;

  return (
    <Alert variant={conflict ? "warning" : "default"}>
      <AlertTitle>
        {conflict ? t("conflict.title") : t("newer.title")}
      </AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <span>{conflict ? t("conflict.alert") : t("newer.desc")}</span>
        <Button
          isLoading={isReloading}
          onClick={conflict ? () => void reload() : takeNewer}
          size="sm"
          type="button"
          variant="outline"
        >
          <ArrowsClockwiseIcon aria-hidden="true" />
          {t("conflict.reload")}
        </Button>
      </AlertDescription>
    </Alert>
  );
};

/** The save bar, noting who saved last and when. */
export const RevisionedFooter = ({
  draft: { base, justSaved },
  namespace,
  trailing,
}: {
  draft: Pick<RevisionedDraft, "base" | "justSaved">;
  namespace: RevisionedNamespace;
  trailing?: React.ReactNode;
}) => {
  const t = useTranslations(namespace);

  return (
    <AutoFormStickyFooter
      className="-mx-4 px-4 sm:-mx-6 sm:px-6"
      status={
        justSaved ? (
          t("save_bar.saved")
        ) : base.updatedAt ? (
          // One span: the note lays its children out as separate items.
          <span>
            {t("last_saved")} <DateFormat date={base.updatedAt} />
            {base.updatedBy
              ? ` · ${t("by", { name: base.updatedBy.name })}`
              : null}
          </span>
        ) : null
      }
      trailing={trailing}
    >
      <FloppyDiskIcon aria-hidden="true" weight="duotone" />
      {t("save_bar.save")}
    </AutoFormStickyFooter>
  );
};
