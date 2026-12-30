import { TrashIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@vitnode/core/components/ui/field";
import { Input } from "@vitnode/core/components/ui/input";
import React from "react";
import { useTranslations } from "use-intl";

export interface DeleteRequest {
  /** Also offers removing it for everyone. */
  canDeleteForAll: boolean;
  ids: readonly number[];
  /** Someone else's message, removed as a moderator: asks for a reason. */
  isModeration: boolean;
}

/** Confirms a removal, and for whom. Stays open with the choice when it fails. */
const DeleteDialog = ({
  isOpen,
  onDelete,
  onOpenChange,
  request,
}: {
  isOpen: boolean;
  /** Resolves to whether it worked. */
  onDelete: (
    ids: readonly number[],
    options: { reason?: string; scope: "all" | "me" },
  ) => Promise<boolean>;
  onOpenChange: (isOpen: boolean) => void;
  request: DeleteRequest;
}) => {
  const t = useTranslations("@vitnode/chats.thread.delete");
  const reasonId = React.useId();
  const [reason, setReason] = React.useState("");
  const [pending, setPending] = React.useState<"all" | "me" | null>(null);
  const { canDeleteForAll, ids, isModeration } = request;

  const submit = async (scope: "all" | "me") => {
    setPending(scope);
    const isDone = await onDelete(ids, {
      reason:
        scope === "all" && isModeration
          ? reason.trim() || undefined
          : undefined,
      scope,
    });
    setPending(null);
    if (isDone) onOpenChange(false);
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={isOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title", { count: ids.length })}</DialogTitle>
          <DialogDescription>
            {canDeleteForAll ? t("desc_choice") : t("desc_me")}
          </DialogDescription>
        </DialogHeader>
        {canDeleteForAll && isModeration && (
          <Field>
            <FieldLabel htmlFor={reasonId}>{t("reason")}</FieldLabel>
            <Input
              aria-describedby={`${reasonId}-desc`}
              id={reasonId}
              maxLength={500}
              onChange={event => {
                setReason(event.target.value);
              }}
              value={reason}
            />
            <FieldDescription id={`${reasonId}-desc`}>
              {t("reason_desc")}
            </FieldDescription>
          </Field>
        )}
        <DialogFooter>
          <DialogCancel />
          <Button
            disabled={pending !== null}
            isLoading={pending === "me"}
            onClick={() => void submit("me")}
            variant={canDeleteForAll ? "outline" : "destructive"}
          >
            <TrashIcon aria-hidden weight="duotone" />
            {t("for_me")}
          </Button>
          {canDeleteForAll && (
            <Button
              disabled={pending !== null}
              isLoading={pending === "all"}
              onClick={() => void submit("all")}
              variant="destructive"
            >
              <TrashIcon aria-hidden weight="duotone" />
              {t("for_all")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default DeleteDialog;
