import type { BanKind } from "@vitnode/api/lib/moderation/bans";

import { useSelector } from "@tanstack/react-form";
import {
  BAN_KINDS,
  BAN_LIMITS,
  BAN_SCOPES,
} from "@vitnode/api/lib/moderation/bans";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import { AutoFormDateTime } from "@/components/form/fields/date-time";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormSelect } from "@/components/form/fields/select";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { setFormFieldError, useFormApi } from "@/components/ui/form";

import type { AdminBanInput } from "./bans-api";

const ValueField = (props: React.ComponentProps<typeof AutoFormInput>) => {
  const t = useTranslations("admin.bans.form");
  const { form } = useFormApi();
  const kind = useSelector(
    form.store,
    state => (state.values as { kind?: BanKind }).kind ?? "ip",
  );

  return (
    <AutoFormInput
      {...props}
      description={t(`value_desc.${kind}`)}
      label={t("value")}
      placeholder={t(`value_placeholder.${kind}`)}
    />
  );
};

export interface BanFormProps {
  onSave: (
    values: AdminBanInput,
  ) => Promise<AdminMutationResult<{ id: number; value: string }>>;
  onSaved: () => void;
}

/** The "Add ban" Sheet form. The server normalizes the value and answers with what it stored. */
export const BanForm = ({ onSave, onSaved }: BanFormProps) => {
  const t = useTranslations("admin.bans.form");

  const formSchema = z.object({
    kind: z.enum(BAN_KINDS).default("ip"),
    value: z.string().trim().min(1).max(BAN_LIMITS.valueMaxLength).default(""),
    scope: z.enum(BAN_SCOPES).default("all"),
    reason: z.string().trim().max(BAN_LIMITS.reasonMaxLength).default(""),
    expiresAt: z.string().nullable().default(null),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    form,
  ) => {
    const result = await onSave({
      expiresAt: values.expiresAt,
      kind: values.kind,
      reason: values.reason === "" ? null : values.reason,
      scope: values.scope,
      value: values.value,
    });

    if ("error" in result) {
      const message = result.error.message ?? "";
      if (result.error.status === 400 && message.includes("invalid_value")) {
        setFormFieldError(form, "value", t("invalid_value"));

        return;
      }
      if (result.error.status === 400 && message.includes("expiration")) {
        setFormFieldError(form, "expiresAt", t("invalid_expiration"));

        return;
      }
      if (result.error.status === 409) {
        setFormFieldError(form, "value", t("duplicate"));

        return;
      }
      toast.error(t("error"), { description: t("error_desc") });

      return;
    }

    toast.success(t("created"), {
      description: t("created_desc", { value: result.data.value }),
    });
    onSaved();
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          id: "kind",
          component: props => (
            <AutoFormSelect
              {...props}
              label={t("kind")}
              labels={BAN_KINDS.map(kind => ({
                label: t(`kinds.${kind}`),
                value: kind,
              }))}
            />
          ),
        },
        {
          id: "value",
          component: props => <ValueField {...props} />,
        },
        {
          id: "scope",
          component: props => (
            <AutoFormSelect
              {...props}
              description={t("scope_desc")}
              label={t("scope")}
              labels={BAN_SCOPES.map(scope => ({
                label: t(`scopes.${scope}`),
                value: scope,
              }))}
            />
          ),
        },
        {
          id: "reason",
          component: props => (
            <AutoFormTextarea
              {...props}
              description={t("reason_desc")}
              label={t("reason")}
            />
          ),
        },
        {
          id: "expiresAt",
          component: props => (
            <AutoFormDateTime
              {...props}
              description={t("expires_at_desc")}
              label={t("expires_at")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      id="ban-new"
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5">
            {rendered.kind}
            {rendered.value}
            {rendered.scope}
            {rendered.reason}
            {rendered.expiresAt}
          </div>
          <AutoFormSheetFooter submitLabel={t("submit")} />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

export default BanForm;
