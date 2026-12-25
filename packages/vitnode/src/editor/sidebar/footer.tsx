import type { ReactElement } from "react";

import {
  ArrowUUpLeftIcon,
  ArrowUUpRightIcon,
  ArrowCounterClockwiseIcon,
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
import { EditorIconButton } from "../icon-button";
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
    canUndo,
    canRedo,
    undo,
    redo,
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
    <footer className="border-border bg-card text-card-foreground flex max-h-1/2 shrink-0 flex-col gap-2 overflow-y-auto overscroll-contain border-t px-3 pt-2 pb-3">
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

        <div className="flex items-center gap-0.5 pointer-coarse:gap-3">
          <EditorIconButton
            label={t("undo")}
            disabled={!canUndo}
            onClick={undo}
            aria-keyshortcuts="Control+z Meta+z"
          >
            <ArrowUUpLeftIcon aria-hidden className="rtl:rotate-180" />
          </EditorIconButton>
          <EditorIconButton
            label={t("redo")}
            disabled={!canRedo}
            onClick={redo}
            aria-keyshortcuts="Control+Shift+z Meta+Shift+z Control+y"
          >
            <ArrowUUpRightIcon aria-hidden className="rtl:rotate-180" />
          </EditorIconButton>
          <ConfirmActionAlertDialog
            description={t("discard_confirm")}
            icon={<ArrowCounterClockwiseIcon aria-hidden />}
            onSubmit={({ onClose }) => {
              discard();
              onClose();
            }}
            submitVariant="destructive"
            textSubmit={t("discard")}
            title={t("discard_title")}
          >
            <EditorIconButton label={t("discard")} disabled={!dirty || saving}>
              <ArrowCounterClockwiseIcon aria-hidden />
            </EditorIconButton>
          </ConfirmActionAlertDialog>
        </div>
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
