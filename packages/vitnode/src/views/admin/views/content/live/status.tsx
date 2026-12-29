import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import { useFormatter, useNow, useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Button } from "@/components/ui/button";
import { SaveStatus } from "@/components/ui/save-status";

import { useContentLive } from "./context";

const SAVED_JUST_NOW_MS = 60_000;
const SAVED_TICK_MS = 15_000;

const SavedAt = ({ savedAt }: { savedAt: string }) => {
  const t = useTranslations("core.content.live.status");
  const format = useFormatter();
  const now = useNow({ updateInterval: SAVED_TICK_MS });
  const date = new Date(savedAt);
  const exact = format.dateTime(date, { timeStyle: "short" });
  const relative =
    now.getTime() - date.getTime() < SAVED_JUST_NOW_MS
      ? t("saved_just_now")
      : t("saved", { time: format.relativeTime(date, now) });

  return (
    <>
      <time
        aria-hidden
        className="tabular-nums"
        dateTime={savedAt}
        suppressHydrationWarning
        title={exact}
      >
        {relative}
      </time>
      <span className="sr-only">{t("saved_at", { time: exact })}</span>
    </>
  );
};

const DIALOG_CLOSE_MS = 300;

const DiscardChanges = ({
  onDiscard,
}: {
  onDiscard: () => Promise<boolean>;
}) => {
  const t = useTranslations("core.content.live.status");

  return (
    <ConfirmActionAlertDialog
      description={t("discard_desc")}
      icon={<ArrowCounterClockwiseIcon aria-hidden />}
      onSubmit={({ onClose }) => {
        onClose();
        window.setTimeout(() => {
          void onDiscard();
        }, DIALOG_CLOSE_MS);
      }}
      textSubmit={t("discard_confirm")}
      title={t("discard_title")}
    >
      <Button
        aria-label={t("discard_label")}
        className="text-muted-foreground hover:text-foreground"
        size="xs"
        type="button"
        variant="ghost"
      >
        <ArrowCounterClockwiseIcon aria-hidden />
        <span className="max-sm:sr-only">{t("discard")}</span>
      </Button>
    </ConfirmActionAlertDialog>
  );
};

/**
 * The live session's save state - saving, failed, an autosaved draft with a
 * Discard button, or when it was last saved - as a `role="status"` line.
 * Renders nothing outside a live editing session or before anything changes.
 * Place it in a custom content form layout's header.
 */
export const ContentLiveStatus = ({ className }: { className?: string }) => {
  const t = useTranslations("core.content.live.status");
  const live = useContentLive();
  if (!live) return null;

  const { dirty, failed, savedAt, saving } = live.status;
  if (!dirty && !failed && !saving && !savedAt) return null;

  const state = saving
    ? "saving"
    : failed
      ? "failed"
      : dirty
        ? "draft"
        : "saved";

  return (
    <div className={cn("flex min-w-0 items-center gap-1", className)}>
      <SaveStatus
        hint={state === "draft" ? t("autosaved_hint") : undefined}
        state={state}
      >
        {state === "saving" ? (
          <span className="max-sm:sr-only">{t("saving")}</span>
        ) : state === "failed" ? (
          t("failed")
        ) : (
          <span className={dirty ? "max-sm:sr-only" : "max-lg:sr-only"}>
            {savedAt ? <SavedAt savedAt={savedAt} /> : t("autosaved")}
          </span>
        )}
      </SaveStatus>
      {dirty ? <DiscardChanges onDiscard={live.discard} /> : null}
    </div>
  );
};
