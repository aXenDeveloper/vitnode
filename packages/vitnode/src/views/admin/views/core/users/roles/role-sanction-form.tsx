import type { SanctionType } from "@vitnode/api/lib/moderation/warnings";

import { ShieldSlashIcon } from "@phosphor-icons/react/ssr";
import { WARNING_LIMITS } from "@vitnode/api/lib/moderation/warnings";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { useDialog } from "@/components/ui/dialog";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";

import type { AdminRoleSanctions } from "./role-sanctions-query";

import {
  applyAdminRoleSanction,
  revokeAdminRoleSanction,
  roleSanctionErrorKey,
} from "./role-sanctions-query";

export type RoleSanctionChange =
  | { action: "apply"; memberCount: number; type: SanctionType }
  | { action: "lift"; id: number; type: SanctionType };

/** Applies or lifts one restriction of a role: until when, and why. */
export const RoleSanctionForm = ({
  change,
  onSaved,
  roleId,
}: {
  change: RoleSanctionChange;
  /** Gets the role's restrictions as they are now, or nothing to read them again. */
  onSaved: (sanctions?: AdminRoleSanctions) => void;
  roleId: number;
}) => {
  const t = useTranslations("admin.role.sanctions");
  const { setIsDirty, setOpen } = useDialog();
  const [idempotencyKey] = React.useState(() => crypto.randomUUID());
  const applies = change.action === "apply";
  const formSchema = z.object({
    endsAt: z.string().nullable().default(null),
    reason: z
      .string({ error: t("form.reason_required") })
      .trim()
      .min(WARNING_LIMITS.explanationMinLength, {
        error: t("form.reason_min", {
          count: WARNING_LIMITS.explanationMinLength,
        }),
      })
      .max(WARNING_LIMITS.sanctionReasonMaxLength),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const result =
      change.action === "apply"
        ? await applyAdminRoleSanction(roleId, {
            endsAt: values.endsAt ? new Date(values.endsAt) : null,
            idempotencyKey,
            reason: values.reason,
            type: change.type,
          })
        : await revokeAdminRoleSanction(roleId, change.id, values.reason);
    if ("error" in result) {
      if (isAdminConfirmationCancelled(result.error)) return;
      toast.error(t(applies ? "apply_failed" : "lift_failed"), {
        description: t(`errors.${roleSanctionErrorKey(result.error)}`),
      });
      // Changed by somebody else meanwhile: show what is true now.
      if (result.error.status === 409) onSaved();

      return;
    }
    setIsDirty?.(false);
    setOpen?.(false);
    onSaved(result.data);
    toast.success(t(applies ? "applied" : "lifted"), {
      description:
        change.action === "apply"
          ? t("applied_desc", { count: change.memberCount })
          : t("lifted_desc"),
    });
  };

  return (
    <AutoForm
      fields={[
        {
          id: "endsAt",
          component: props => (
            <AutoFormDateTime
              {...props}
              label={t("form.until")}
              tip={t("form.until_tip")}
            />
          ),
          hidden: () => !applies,
        },
        {
          id: "reason",
          component: props => (
            <AutoFormTextarea
              {...props}
              label={t("form.reason")}
              rows={3}
              tip={t("form.reason_tip")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      layout={fields => (
        <div className="flex flex-col gap-5">
          {fields.endsAt}
          {fields.reason}
          <AutoFormSubmitButton
            className="w-full"
            variant={applies ? "destructive" : "default"}
          >
            <ShieldSlashIcon aria-hidden weight="duotone" />
            {applies
              ? t(`confirm.${change.type}.submit`)
              : t("lift_confirm.submit")}
          </AutoFormSubmitButton>
        </div>
      )}
      onSubmit={onSubmit}
    />
  );
};
