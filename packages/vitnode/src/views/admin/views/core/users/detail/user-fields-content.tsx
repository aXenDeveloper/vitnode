import {
  CheckIcon,
  EnvelopeIcon,
  LinkIcon,
  PencilIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { sharedPagePart } from "@/tanstack/view-transitions/shared";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";
import type { AdminUserUpdateInput } from "@/views/admin/views/core/users/users-mutations";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TooltipWithContent } from "@/components/ui/tooltip";
import {
  adminErrorCodeOf,
  isAdminConfirmationCancelled,
} from "@/views/admin/views/core/shared/admin-mutation";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";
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
  field,
  id,
  inline = false,
  label,
  onUpdate,
  showUnverified = false,
  type = "text",
  value,
  valueAttributes,
  valueClassName,
}: {
  as?: "h1" | "h2" | "span";
  canEdit?: boolean;
  field: "email" | "name";
  id: number;
  inline?: boolean;
  label: string;
  onUpdate: UpdateAdminUser;
  showUnverified?: boolean;
  type?: "email" | "text";
  value: string;
  valueAttributes?: ReturnType<typeof sharedPagePart>;
  valueClassName?: string;
}) => {
  const t = useTranslations("admin.user");
  const tGlobal = useTranslations("core.global");
  const tError = useTranslations("core.global.errors");
  const [isEditing, setIsEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const [isPending, startTransition] = React.useTransition();
  const returnFocus = React.useRef(false);

  // The form replaces the edit button, so focus goes back to it on close.
  const closeEditor = () => {
    returnFocus.current = true;
    setIsEditing(false);
  };

  const onSave = () => {
    const next = draft.trim();

    if (!next || next === value) {
      closeEditor();

      return;
    }

    startTransition(async () => {
      const result = await onUpdate(id, { [field]: next });

      if ("error" in result) {
        if (isAdminConfirmationCancelled(result.error)) return;

        toast.error(tError("title"), {
          description:
            adminErrorCodeOf(result.error.message) === "account_held"
              ? t("show.security.holds.email_locked")
              : result.error.status === 409
                ? t(
                    field === "email"
                      ? "create.email.exists"
                      : "create.name.exists",
                  )
                : tError("internal_server_error"),
        });

        return;
      }

      toast.success(
        t(field === "email" ? "show.emailSaved" : "show.nameSaved"),
        { description: t("show.valueSavedDesc", { value: next }) },
      );
      closeEditor();
    });
  };

  if (isEditing) {
    return (
      <form
        className="flex w-full items-center gap-2"
        onSubmit={event => {
          event.preventDefault();
          onSave();
        }}
      >
        {Tag === "h1" && <h1 className="sr-only">{value}</h1>}
        <Input
          aria-label={label}
          autoFocus
          className="flex-1"
          disabled={isPending}
          minLength={type === "email" ? undefined : 3}
          name={field}
          onChange={event => {
            setDraft(event.target.value);
          }}
          onKeyDown={event => {
            if (event.key === "Escape") closeEditor();
          }}
          required
          type={type}
          value={draft}
        />
        <IconAction
          isLoading={isPending}
          size="icon-sm"
          tooltip={tGlobal("save")}
          type="submit"
          variant="default"
        >
          <CheckIcon aria-hidden />
        </IconAction>
        <IconAction
          disabled={isPending}
          onClick={closeEditor}
          size="icon-sm"
          tooltip={tGlobal("cancel")}
          type="button"
        >
          <XIcon aria-hidden />
        </IconAction>
      </form>
    );
  }

  const editButton = canEdit && (
    <TooltipWithContent text={label}>
      <Button
        aria-label={label}
        className={inline ? "ms-1 align-middle" : undefined}
        onClick={() => {
          setDraft(value);
          setIsEditing(true);
        }}
        ref={button => {
          if (!button || !returnFocus.current) return;
          returnFocus.current = false;
          button.focus();
        }}
        size={inline ? "icon-xs" : "icon-sm"}
        variant={inline ? "ghost" : "secondary"}
      >
        <PencilIcon aria-hidden weight="duotone" />
      </Button>
    </TooltipWithContent>
  );

  if (inline) {
    return (
      <div className="max-w-full text-balance wrap-anywhere">
        <Tag className={valueClassName} {...valueAttributes}>
          {value}
        </Tag>
        {editButton}
      </div>
    );
  }

  return (
    <div className="flex max-w-full min-w-0 items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Tag className={valueClassName} {...valueAttributes}>
          {value}
        </Tag>
        {showUnverified && (
          <>
            <TooltipWithContent text={t("show.emailNotVerified")}>
              <EnvelopeIcon
                aria-hidden
                className="text-destructive size-5 shrink-0"
                weight="duotone"
              />
            </TooltipWithContent>
            <span className="sr-only">{t("show.emailNotVerified")}</span>
          </>
        )}
      </div>
      {editButton}
    </div>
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
