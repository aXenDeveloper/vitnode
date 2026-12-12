import type { WebhookUrlError } from "@vitnode/api/lib/webhooks/const";

import { useSelector } from "@tanstack/react-form";
import {
  WEBHOOK_LIMITS,
  WEBHOOK_URL_ERRORS,
} from "@vitnode/api/lib/webhooks/const";
import { PlusIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import {
  AutoForm,
  AutoFormSubmitButton,
  setFormFieldError,
} from "@/components/form/auto-form";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { useFormApi } from "@/components/ui/form";

import type { AdminWebhookInput } from "./webhooks-mutations";
import type { AdminWebhook } from "./webhooks-query";

import { WebhookEventsField } from "./webhook-events-field";
import { webhookErrorCodeOf } from "./webhooks-mutations";

export interface WebhookFormProps {
  onSave: (args: {
    id?: number;
    values: AdminWebhookInput;
  }) => Promise<AdminMutationResult<{ id: number; secret?: string }>>;
  /** Called after a save; `secret` is set when the webhook was just created. */
  onSaved: (result: { id: number; secret?: string }) => void;
  webhook?: AdminWebhook;
}

const isUrlError = (code: null | string): code is WebhookUrlError =>
  WEBHOOK_URL_ERRORS.some(item => item === code);

const Section = ({
  children,
  title,
}: {
  children: React.ReactNode;
  title: string;
}) => (
  <section className="flex flex-col gap-4">
    <h3 className="text-base font-semibold text-balance">{title}</h3>
    {children}
  </section>
);

const PersonalDataWarning = () => {
  const t = useTranslations("admin.webhooks.form");
  const { form } = useFormApi();
  const on = useSelector(
    form.store,
    state =>
      (state.values as { includePersonalData?: boolean })
        .includePersonalData === true,
  );
  if (!on) return null;

  return (
    <Alert variant="warning">
      <AlertDescription className="leading-relaxed">
        {t("personal_warning")}
      </AlertDescription>
    </Alert>
  );
};

/** Create or edit one webhook: endpoint, events, privacy. Lazy-loaded in a Dialog. */
export const WebhookForm = ({ onSave, onSaved, webhook }: WebhookFormProps) => {
  const t = useTranslations("admin.webhooks.form");
  const tErrors = useTranslations("core.global.errors");
  const tGlobal = useTranslations("core.global");

  const formSchema = z.object({
    name: z
      .string()
      .trim()
      .min(1, { message: tErrors("field_required") })
      .max(WEBHOOK_LIMITS.nameMaxLength)
      .default(webhook?.name ?? ""),
    url: z
      .string()
      .trim()
      .min(1, { message: tErrors("field_required") })
      .max(WEBHOOK_LIMITS.urlMaxLength)
      .default(webhook?.url ?? ""),
    events: z
      .array(z.string())
      .min(1, { message: t("events_required") })
      .max(WEBHOOK_LIMITS.maxEvents)
      .default(webhook?.events ?? []),
    includePersonalData: z
      .boolean()
      .default(webhook?.includePersonalData ?? false),
    enabled: z.boolean().default(webhook?.enabled ?? true),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    form,
  ) => {
    const result = await onSave({ id: webhook?.id, values });

    if ("error" in result) {
      const code = webhookErrorCodeOf(result.error);
      if (isUrlError(code)) {
        setFormFieldError(form, "url", t(`errors.${code}`));

        return;
      }
      toast.error(t("error"), {
        description:
          code === "unknown_event"
            ? t("errors.unknown_event")
            : code === "limit_reached"
              ? t("errors.limit_reached", { max: WEBHOOK_LIMITS.maxWebhooks })
              : t("errors.unknown"),
      });

      return;
    }

    if (webhook) {
      toast.success(t("updated"), { description: t("updated_desc") });
    } else {
      toast.success(t("created"), { description: t("created_desc") });
    }
    onSaved(result.data);
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          id: "name",
          component: props => (
            <AutoFormInput
              {...props}
              description={t("name_desc")}
              label={t("name")}
            />
          ),
        },
        {
          id: "url",
          component: props => (
            <AutoFormInput
              {...props}
              description={t("url_desc")}
              inputMode="url"
              label={t("url")}
              placeholder="https://"
            />
          ),
        },
        {
          id: "events",
          component: props => (
            <WebhookEventsField
              {...props}
              description={t("events_desc")}
              label={t("events")}
            />
          ),
        },
        {
          id: "includePersonalData",
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("personal_desc")}
              label={t("personal")}
            />
          ),
        },
        {
          id: "enabled",
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("enabled_desc")}
              label={t("enabled")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      id={webhook ? `webhook-${webhook.id}` : "webhook-new"}
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto overscroll-contain p-4">
            <Section title={t("sections.endpoint")}>
              {rendered.name}
              {rendered.url}
            </Section>
            <Section title={t("sections.events")}>{rendered.events}</Section>
            <Section title={t("sections.privacy")}>
              {rendered.includePersonalData}
              <PersonalDataWarning />
              {rendered.enabled}
            </Section>
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t p-4">
            <DialogClose
              render={<Button variant="ghost">{tGlobal("cancel")}</Button>}
            />
            <AutoFormSubmitButton>
              {webhook ? <SaveIcon aria-hidden /> : <PlusIcon aria-hidden />}
              {webhook ? t("submit_edit") : t("submit_create")}
            </AutoFormSubmitButton>
          </div>
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};

export default WebhookForm;
