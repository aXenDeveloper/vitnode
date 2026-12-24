import type { ReactElement } from "react";

import {
  ArrowUUpLeftIcon,
  EyeIcon,
  FloppyDiskIcon,
  SignOutIcon,
} from "@phosphor-icons/react/ssr";
import { useTranslations } from "use-intl";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TooltipWithContent } from "@/components/ui/tooltip";

import type { EditorStatus } from "./status";

import { useVisualEditor } from "../context";
import { zoneDisplayName } from "../zones/zone-name";
import { editorStatus } from "./status";

const STATUS_VARIANTS = {
  failed: "destructive",
  saved: "success",
  saving: "secondary",
  unsaved: "warning",
} as const satisfies Record<EditorStatus, string>;

export const EditorSidebarFooter = (): ReactElement => {
  const {
    dirty,
    discard,
    dispatch,
    exit,
    preview,
    save,
    saveStatus,
    setPreview,
    state,
    unsafeZoneIds,
  } = useVisualEditor();
  const t = useTranslations("core.editor");
  const status = editorStatus(dirty, saveStatus);
  const statusLabels: Record<EditorStatus, string> = {
    failed: t("save_failed"),
    saved: t("saved"),
    saving: t("saving"),
    unsaved: t("unsaved"),
  };
  const saving = saveStatus === "saving";
  const blocked = unsafeZoneIds.length > 0;
  const dropped = state.droppedZoneIds;

  return (
    <footer className="border-border bg-muted text-foreground flex max-h-1/2 shrink-0 flex-col gap-2 overflow-y-auto overscroll-contain border-t px-3 pt-2 pb-3">
      {dropped.length === 0 ? null : (
        <div
          className="border-destructive/30 bg-destructive-soft text-destructive flex flex-col items-start gap-2 rounded-lg border p-3"
          role="alert"
        >
          <p className="text-sm leading-relaxed text-pretty">
            {t("dropped.desc", {
              zones: dropped.map(zoneDisplayName).join(", "),
            })}
          </p>

          <Button
            onClick={() => {
              dispatch({ type: "dismiss-dropped" });
            }}
            size="sm"
            variant="ghost"
          >
            {t("dropped.dismiss")}
          </Button>
        </div>
      )}

      {blocked ? (
        <p
          className="text-destructive text-sm leading-relaxed text-pretty"
          role="alert"
        >
          {t("unsafe.desc")}
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <Badge
          className="min-w-0 shrink"
          role="status"
          variant={STATUS_VARIANTS[status]}
        >
          <span className="truncate">{statusLabels[status]}</span>
        </Badge>

        <ConfirmActionAlertDialog
          description={t("discard_confirm")}
          icon={<ArrowUUpLeftIcon aria-hidden />}
          onSubmit={({ onClose }) => {
            discard();
            onClose();
          }}
          submitVariant="destructive"
          textSubmit={t("discard")}
          title={t("discard_title")}
        >
          <Button
            className="-me-2.5"
            disabled={!dirty || saving}
            size="sm"
            variant="ghost"
          >
            <ArrowUUpLeftIcon aria-hidden />
            {t("discard")}
          </Button>
        </ConfirmActionAlertDialog>
      </div>

      <div className="flex flex-wrap gap-2">
        <TooltipWithContent text={t("preview")}>
          <Button
            aria-label={t("preview")}
            aria-pressed={preview}
            onClick={() => {
              setPreview(!preview);
            }}
            size="icon-sm"
            variant="outline"
          >
            <EyeIcon aria-hidden weight="duotone" />
          </Button>
        </TooltipWithContent>

        <Button onClick={exit} size="sm" variant="outline">
          <SignOutIcon aria-hidden />
          {t("finish")}
        </Button>

        <Button
          className="flex-1"
          disabled={!dirty || saving || blocked}
          isLoading={saving}
          onClick={save}
          size="sm"
        >
          <FloppyDiskIcon aria-hidden weight="duotone" />
          {t("save")}
        </Button>
      </div>
    </footer>
  );
};
