import type { ReactElement } from "react";

import { FilePenLineIcon, LogOutIcon, SaveIcon } from "lucide-react";
import { useTranslations } from "use-intl";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

import type { VisualEditorSaveStatus } from "../context";

export const LeaveConfirmDialog = ({
  onConfirm,
  onOpenChange,
  onSave,
  open,
  saveStatus = "idle",
}: {
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  onSave?: () => void;
  open: boolean;
  saveStatus?: VisualEditorSaveStatus;
}): ReactElement => {
  const t = useTranslations("core.editor");
  const saving = saveStatus === "saving";

  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent
        footer={
          <AlertDialogFooter>
            <AlertDialogCancel variant="link">
              {t("leave.cancel")}
            </AlertDialogCancel>

            <AlertDialogAction
              disabled={saving}
              onClick={onConfirm}
              variant="destructive"
            >
              <LogOutIcon aria-hidden />
              {t("leave.confirm")}
            </AlertDialogAction>

            {onSave ? (
              <Button disabled={saving} isLoading={saving} onClick={onSave}>
                <SaveIcon aria-hidden />
                {t("leave.save")}
              </Button>
            ) : null}
          </AlertDialogFooter>
        }
      >
        <AlertDialogHeader>
          <AlertDialogMedia aria-hidden>
            <FilePenLineIcon />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {onSave ? t("leave.choice_title") : t("leave.title")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {onSave ? t("leave.choice_desc") : t("leave.desc")}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {saveStatus === "error" ? (
          <p
            className="text-destructive text-sm leading-relaxed text-pretty"
            role="status"
          >
            {t("save_failed")}
          </p>
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
};
