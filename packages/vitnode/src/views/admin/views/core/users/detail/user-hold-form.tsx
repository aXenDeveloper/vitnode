import { LockKeyIcon } from "@phosphor-icons/react/ssr";
import {
  ACCOUNT_HOLD_MANUAL_REASONS,
  ACCOUNT_HOLD_NOTE_MAX_LENGTH,
  type AccountHoldReason,
} from "@vitnode/api/lib/shared/account-holds";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { useDialog } from "@/components/ui/dialog";
import { isAdminConfirmationCancelled } from "@/views/admin/views/core/shared/admin-mutation";

import type { AdminUserDetail } from "./user-query";

import { holdErrorKey, placeAdminUserHold } from "./user-holds-query";

/** Put a user on hold for `reason`: until when, and a note for other staff. */
export const UserHoldForm = ({
  onSaved,
  reason,
  user,
}: {
  onSaved: () => Promise<void>;
  reason: AccountHoldReason;
  user: AdminUserDetail;
}) => {
  const t = useTranslations("admin.user.show.security.holds");
  const { setIsDirty, setOpen } = useDialog();
  const isManual = ACCOUNT_HOLD_MANUAL_REASONS.includes(reason);
  const formSchema = z.object({
    expiresAt: z.string().nullable().default(null),
    note: z.string().max(ACCOUNT_HOLD_NOTE_MAX_LENGTH).default(""),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const result = await placeAdminUserHold(user.id, {
      expiresAt:
        isManual || !values.expiresAt ? null : new Date(values.expiresAt),
      note: values.note,
      reason,
    });
    if ("error" in result) {
      if (isAdminConfirmationCancelled(result.error)) return;
      toast.error(t("place_failed"), {
        description: t(`errors.${holdErrorKey(result.error.message)}`),
      });
      // Somebody else placed the same hold: show it.
      if (result.error.status === 409) await onSaved();

      return;
    }
    await onSaved();
    setIsDirty?.(false);
    setOpen?.(false);
    toast.success(t("placed"), {
      description: t("placed_desc", { name: user.name }),
    });
  };

  return (
    <AutoForm
      fields={[
        {
          id: "expiresAt",
          component: props => (
            <AutoFormDateTime
              {...props}
              label={t("form.expires")}
              tip={t("form.expires_tip")}
            />
          ),
          hidden: () => isManual,
        },
        {
          id: "note",
          component: props => (
            <AutoFormTextarea
              {...props}
              label={t("form.note")}
              rows={4}
              tip={t("form.note_tip")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      layout={fields => (
        <div className="flex flex-col gap-5">
          {fields.expiresAt}
          {fields.note}
          <AutoFormSubmitButton className="w-full">
            <LockKeyIcon aria-hidden weight="duotone" />
            {t("place")}
          </AutoFormSubmitButton>
        </div>
      )}
      onSubmit={onSubmit}
    />
  );
};
