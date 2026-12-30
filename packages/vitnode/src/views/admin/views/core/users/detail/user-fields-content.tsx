import { EnvelopeIcon, LinkIcon, PencilIcon } from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { sharedPagePart } from "@/tanstack/view-transitions/shared";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminUserUpdateInput } from "@/views/admin/views/core/users/users-mutations";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog } from "@/components/ui/dialog";
import { InlineEdit } from "@/components/ui/inline-edit";
import { TooltipWithContent } from "@/components/ui/tooltip";
import {
  adminErrorCodeOf,
  isAdminConfirmationCancelled,
} from "@/views/admin/views/core/shared/admin-mutation";
import { IconDialogTrigger } from "@/views/admin/views/core/shared/icon-dialog-trigger";

import { EditSheetContent } from "./edit-sheet-content";

/** How the page performs a user update. Supplied by whichever app mounts this. */
export type UpdateAdminUser = (
  id: number,
  input: AdminUserUpdateInput,
) => Promise<AdminMutationResult<{ nameCode: string }>>;

export const EditUserFieldContent = ({
  as: Tag = "span",
  canEdit = true,
  className,
  field,
  id,
  inline = false,
  label,
  onUpdate,
  showUnverified = false,
  type = "text",
  value,
  valueAttributes,
}: {
  as?: "h2" | "span";
  canEdit?: boolean;
  /** Type size and weight, shared by the value and its field. */
  className?: string;
  field: "email" | "name";
  id: number;
  inline?: boolean;
  label: string;
  onUpdate: UpdateAdminUser;
  showUnverified?: boolean;
  type?: "email" | "text";
  value: string;
  valueAttributes?: ReturnType<typeof sharedPagePart>;
}) => {
  const t = useTranslations("admin.user");
  const tError = useTranslations("core.global.errors");

  const onSave = async (next: string) => {
    const result = await onUpdate(id, { [field]: next });

    if ("error" in result) {
      if (isAdminConfirmationCancelled(result.error)) return false;

      if (adminErrorCodeOf(result.error.message) === "account_held") {
        return t("show.security.holds.email_locked");
      }

      return result.error.status === 409
        ? t(field === "email" ? "create.email.exists" : "create.name.exists")
        : tError("internal_server_error");
    }

    toast.success(t(field === "email" ? "show.emailSaved" : "show.nameSaved"), {
      description: t("show.valueSavedDesc", { value: next }),
    });

    return true;
  };

  return (
    <InlineEdit
      align={inline ? "center" : "start"}
      className={className}
      key={`${id}-${field}-${canEdit}`}
      label={label}
      minLength={type === "email" ? undefined : 3}
      name={field}
      onSave={onSave}
      readOnly={!canEdit}
      // Signing in depends on these, so leaving the field must not change them.
      saveOnBlur={false}
      type={type}
      value={value}
    >
      {shown => (
        <span className="inline-flex max-w-full items-center gap-2">
          <Tag className="min-w-0" {...valueAttributes}>
            {shown}
          </Tag>
          {showUnverified && shown === value ? (
            <>
              <TooltipWithContent text={t("show.emailNotVerified")}>
                <EnvelopeIcon
                  aria-hidden
                  className="text-destructive relative z-1 size-5 shrink-0"
                  weight="duotone"
                />
              </TooltipWithContent>
              <span className="sr-only">{t("show.emailNotVerified")}</span>
            </>
          ) : null}
        </span>
      )}
    </InlineEdit>
  );
};

const NameCodeForm = React.lazy(async () =>
  import("./name-code-form").then(module => ({
    default: module.NameCodeForm,
  })),
);

export const EditNameCodeContent = ({
  id,
  nameCode,
  onUpdate,
}: {
  id: number;
  nameCode: string;
  onUpdate: UpdateAdminUser;
}) => {
  const t = useTranslations("admin.user.show");

  return (
    <Dialog>
      <IconDialogTrigger size="icon-xs" tooltip={t("editNameCode")}>
        <PencilIcon aria-hidden weight="duotone" />
      </IconDialogTrigger>

      <EditSheetContent
        description={t("editNameCodeDesc")}
        title={
          <>
            <LinkIcon aria-hidden className="size-5" />
            {t("editNameCode")}
          </>
        }
      >
        <Alert variant="warning">
          <AlertTitle>{t("editNameCodeWarningTitle")}</AlertTitle>
          <AlertDescription>{t("editNameCodeWarning")}</AlertDescription>
        </Alert>

        <NameCodeForm id={id} nameCode={nameCode} onUpdate={onUpdate} />
      </EditSheetContent>
    </Dialog>
  );
};
