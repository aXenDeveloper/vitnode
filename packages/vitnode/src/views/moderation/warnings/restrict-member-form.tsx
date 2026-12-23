import type { SanctionType } from "@vitnode/api/lib/moderation/warnings";

import { useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import {
  SANCTION_TYPES,
  WARNING_LIMITS,
} from "@vitnode/api/lib/moderation/warnings";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { AutoForm, AutoFormSubmitButton } from "@/components/form/auto-form";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { useDialog } from "@/components/ui/dialog";
import { useFormApi } from "@/components/ui/form";
import { ValueSwap } from "@/components/ui/value-swap";

import { SANCTION_ICONS } from "./sanction-icons";
import {
  ACCOUNT_STATUS_QUERY_KEY,
  applySanction,
  WARNINGS_QUERY_ROOT,
} from "./warnings-api";

const isSanctionType = (value: unknown): value is SanctionType =>
  SANCTION_TYPES.some(type => type === value);

/** Names what the chosen restriction does, so the last click is no surprise. */
const Submit = () => {
  const t = useTranslations("core.moderation.warn.sanctions.apply.submit");
  const { form } = useFormApi();
  const value: unknown = useSelector(
    form.store,
    state => (state.values as { type?: unknown }).type,
  );
  const type = isSanctionType(value) ? value : "posting_restriction";
  const Icon = SANCTION_ICONS[type];

  return (
    <AutoFormSubmitButton className="w-full" variant="destructive">
      <Icon aria-hidden="true" weight="duotone" />
      <ValueSwap swapKey={type}>{t(type)}</ValueSwap>
    </AutoFormSubmitButton>
  );
};

/** Restricts one member: how, until when, and why for other staff. */
export const RestrictMemberForm = ({
  user,
}: {
  user: { id: number; name: string };
}) => {
  const t = useTranslations("core.moderation.warn");
  const tApply = useTranslations("core.moderation.warn.sanctions.apply");
  const tSanctions = useTranslations("core.moderation.warn.sanctions");
  const tConfirm = useTranslations("core.moderation.profile_card.confirm");
  const queryClient = useQueryClient();
  const { setIsDirty, setOpen } = useDialog();
  // One key per opened form: sending it twice restricts the member once.
  const [idempotencyKey] = React.useState(() => crypto.randomUUID());
  const formSchema = z.object({
    type: z.enum(SANCTION_TYPES).default("posting_restriction"),
    endsAt: z.string().nullable().default(null),
    reason: z
      .string({ error: tConfirm("reason_required") })
      .trim()
      .min(WARNING_LIMITS.explanationMinLength, {
        error: tConfirm("reason_min", {
          count: WARNING_LIMITS.explanationMinLength,
        }),
      })
      .max(WARNING_LIMITS.sanctionReasonMaxLength, {
        error: tConfirm("reason_max", {
          count: WARNING_LIMITS.sanctionReasonMaxLength,
        }),
      }),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async values => {
    const result = await applySanction({
      endsAt: values.endsAt ? new Date(values.endsAt) : null,
      idempotencyKey,
      reason: values.reason,
      type: values.type,
      userId: user.id,
    });
    if (!result.ok) {
      toast.error(tApply("failed"), {
        description: t(
          `errors.${result.failure === "conflict" ? "unknown" : result.failure}`,
        ),
      });

      return;
    }
    setIsDirty?.(false);
    setOpen?.(false);
    toast.success(tApply(`done.${values.type}`), {
      description: tApply("done_desc", { name: user.name }),
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: WARNINGS_QUERY_ROOT }),
      queryClient.invalidateQueries({ queryKey: ACCOUNT_STATUS_QUERY_KEY }),
    ]);
  };

  return (
    <AutoForm
      fields={[
        {
          id: "type",
          component: props => (
            <AutoFormRadioGroup
              {...props}
              label={tApply("type")}
              labels={SANCTION_TYPES.map(value => ({
                description: tSanctions(`effects.${value}`),
                label: tSanctions(`types.${value}`),
                value,
              }))}
            />
          ),
        },
        {
          id: "endsAt",
          component: props => (
            <AutoFormDateTime
              {...props}
              label={tApply("until")}
              tip={tApply("until_tip")}
            />
          ),
        },
        {
          id: "reason",
          component: props => (
            <AutoFormTextarea
              {...props}
              label={tApply("reason")}
              rows={3}
              tip={tApply("reason_tip")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      layout={fields => (
        <div className="flex flex-col gap-5">
          {fields.type}
          {fields.endsAt}
          {fields.reason}
          <Submit />
        </div>
      )}
      onSubmit={onSubmit}
    />
  );
};
