import { TrashIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useLastPresent } from "@/hooks/use-last-present";

import type { AdminProfileField } from "./profile-fields-query";

import { adminProfileFieldImpact } from "./profile-fields-mutations";

/**
 * Permanently deletes an archived field after showing how many answers go
 * with it and asking for its key, typed out.
 */
export const ProfileFieldDeleteDialog = ({
  field: openField,
  onClose,
  onDelete,
}: {
  field: AdminProfileField | null;
  onClose: () => void;
  onDelete: (
    id: number,
    confirmKey: string,
  ) => Promise<AdminMutationResult<{ answers: number }>>;
}) => {
  const t = useTranslations("admin.profile_fields.delete");
  const tLoadError = useTranslations("admin.profile_fields.load_error");
  const field = useLastPresent(openField);
  const [typed, setTyped] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const inputId = React.useId();
  const impact = useQuery({
    enabled: openField !== null,
    queryFn: async () => {
      if (!field) throw new Error("No profile field selected.");
      const result = await adminProfileFieldImpact(field.id);
      if ("error" in result) {
        throw new Error(
          `Loading the profile field impact answered ${result.error.status}.`,
        );
      }

      return result.data;
    },
    queryKey: ["vitnode", "admin", "profile-field-impact", field?.id],
    staleTime: 0,
  });
  const matches = field !== null && typed === field.key;

  return (
    <AlertDialog
      onOpenChange={open => {
        if (!open) {
          setTyped("");
          onClose();
        }
      }}
      open={openField !== null}
    >
      <AlertDialogContent
        footer={
          <AlertDialogFooter>
            <AlertDialogCancel />
            <Button
              disabled={!matches || !impact.isSuccess}
              isLoading={pending}
              onClick={async () => {
                if (!field) return;
                setPending(true);
                try {
                  const result = await onDelete(field.id, typed);
                  if ("error" in result) {
                    toast.error(t("error"), { description: t("error_desc") });

                    return;
                  }
                  toast.success(t("success"), {
                    description: t("success_desc", {
                      count: result.data.answers,
                      key: field.key,
                    }),
                  });
                  setTyped("");
                  onClose();
                } finally {
                  setPending(false);
                }
              }}
              variant="destructive"
            >
              <TrashIcon aria-hidden weight="duotone" />
              {t("confirm")}
            </Button>
          </AlertDialogFooter>
        }
      >
        <AlertDialogHeader>
          <AlertDialogMedia className="text-destructive">
            <TrashIcon aria-hidden weight="duotone" />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {t("title", { key: field?.key ?? "" })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {impact.isPending ? (
              <Skeleton className="mx-auto h-5 w-64" />
            ) : impact.isError ? (
              <span role="alert">{tLoadError("desc")}</span>
            ) : (
              t("desc", { count: impact.data.answers })
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-2 text-start">
          <Label htmlFor={inputId}>
            {t("type_key", { key: field?.key ?? "" })}
          </Label>
          <Input
            autoComplete="off"
            id={inputId}
            onChange={event => {
              setTyped(event.target.value);
            }}
            spellCheck={false}
            value={typed}
          />
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
};
