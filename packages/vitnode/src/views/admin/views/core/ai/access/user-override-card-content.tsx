import { PencilIcon, SparkleIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { formatAiPoints } from "@/lib/ai/format-points";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending/shapes";
import { DetailFrame } from "@/views/admin/views/core/users/detail/user-profile-cards";

import type { AdminAiUserOverride } from "../ai-query";
import type { AiUserOverrideFormProps } from "./user-override-form";

const AiUserOverrideForm = React.lazy(async () =>
  import("./user-override-form").then(module => ({
    default: module.AiUserOverrideForm,
  })),
);

export interface AiUserOverrideCardProps {
  canManage: boolean;
  onDelete: (userId: number) => Promise<AdminMutationResult<true>>;
  onSave: AiUserOverrideFormProps["onSave"];
  override: AdminAiUserOverride | null;
  userId: number;
}

const OverrideSummary = ({
  override,
}: {
  override: AdminAiUserOverride | null;
}) => {
  const t = useTranslations("admin.user.ai");
  const locale = useLocale();

  if (!override) {
    return (
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("follows_roles")}
      </p>
    );
  }
  if (override.blocked)
    return <Badge variant="destructive">{t("blocked")}</Badge>;
  if (override.unlimited)
    return <Badge variant="success">{t("unlimited")}</Badge>;
  if (override.monthlyPoints === null) {
    return (
      <p className="text-muted-foreground text-sm leading-relaxed">
        {t("follows_roles")}
      </p>
    );
  }

  return (
    <Badge variant="outline">
      {t("points_month", {
        points: formatAiPoints(override.monthlyPoints, locale),
      })}
    </Badge>
  );
};

export const AiUserOverrideCardContent = ({
  canManage,
  onDelete,
  onSave,
  override,
  userId,
}: AiUserOverrideCardProps) => {
  const t = useTranslations("admin.user.ai");
  const tError = useTranslations("core.global.errors");
  const [removeOpen, setRemoveOpen] = React.useState(false);

  return (
    <DetailFrame
      action={
        canManage ? (
          <>
            <Dialog>
              <TooltipWithContent text={t("edit")}>
                <DialogTrigger
                  render={
                    <Button
                      aria-label={t("edit")}
                      size="icon-sm"
                      variant="ghost"
                    />
                  }
                >
                  <PencilIcon aria-hidden weight="duotone" />
                </DialogTrigger>
              </TooltipWithContent>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t("edit")}</DialogTitle>
                  <DialogDescription>{t("form_desc")}</DialogDescription>
                </DialogHeader>
                <React.Suspense fallback={<FormFieldsPendingSkeleton />}>
                  <AiUserOverrideForm
                    data={override}
                    onSave={onSave}
                    userId={userId}
                  />
                </React.Suspense>
              </DialogContent>
            </Dialog>
            {override ? (
              <>
                <TooltipWithContent text={t("remove.title")}>
                  <Button
                    aria-label={t("remove.title")}
                    onClick={() => {
                      setRemoveOpen(true);
                    }}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <TrashIcon aria-hidden weight="duotone" />
                  </Button>
                </TooltipWithContent>
                <ConfirmActionAlertDialog
                  description={t("remove.desc")}
                  icon={<TrashIcon aria-hidden weight="duotone" />}
                  onOpenChange={setRemoveOpen}
                  onSubmit={async ({ onClose }) => {
                    const result = await onDelete(userId);
                    if ("error" in result) {
                      toast.error(tError("title"), {
                        description: tError("internal_server_error"),
                      });

                      return;
                    }
                    toast.success(t("remove.success"), {
                      description: t("remove.success_desc"),
                    });
                    onClose();
                  }}
                  open={removeOpen}
                  textSubmit={t("remove.confirm")}
                  title={t("remove.question")}
                />
              </>
            ) : null}
          </>
        ) : null
      }
      description={t("desc")}
      icon={SparkleIcon}
      title={t("title")}
    >
      <OverrideSummary override={override} />
    </DetailFrame>
  );
};
