import {
  SPAM_ACTIONS,
  SPAM_TRUST_LIMITS,
} from "@vitnode/api/lib/moderation/spam/const";
import { PlugIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { DateFormat } from "@/components/date-format";
import { AutoForm } from "@/components/form/auto-form";
import { AutoFormNumber } from "@/components/form/fields/number";
import { AutoFormRadioGroup } from "@/components/form/fields/radio-group";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";

import type { AdminSpamSettingsInput, AdminSpamStatus } from "./spam-api";

const Section = ({
  children,
  desc,
  title,
}: {
  children: React.ReactNode;
  desc?: string;
  title: string;
}) => (
  <section className="bg-card ring-foreground/10 flex flex-col gap-4 rounded-xl p-4 ring-1 md:p-6">
    <div className="flex flex-col gap-1">
      <h2 className="text-foreground text-base font-semibold text-balance">
        {title}
      </h2>
      {desc ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {desc}
        </p>
      ) : null}
    </div>
    {children}
  </section>
);

const ServiceStatus = ({ status }: { status: AdminSpamStatus }) => {
  const t = useTranslations("admin.moderation.spam.service");
  const { adapter, lastError } = status;

  return (
    <Section title={t("title")}>
      <div className="flex flex-wrap items-center gap-2">
        <PlugIcon aria-hidden="true" className="text-muted-foreground size-4" />
        {adapter.configured ? (
          <>
            <span className="text-foreground text-sm font-medium">
              {adapter.name}
            </span>
            <Badge variant="success">{t("configured")}</Badge>
            {adapter.learns ? (
              <Badge variant="secondary">{t("learns")}</Badge>
            ) : null}
          </>
        ) : (
          <Badge variant="outline">{t("not_configured")}</Badge>
        )}
      </div>
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {adapter.configured ? t("configured_desc") : t("not_configured_desc")}
      </p>
      {adapter.configured ? (
        <Alert variant="info">
          <AlertTitle>{t("privacy_title")}</AlertTitle>
          <AlertDescription className="text-pretty">
            {t("privacy_desc")}
          </AlertDescription>
        </Alert>
      ) : null}
      {lastError ? (
        <Alert variant="warning">
          <AlertTitle>{t("last_error")}</AlertTitle>
          <AlertDescription className="flex flex-col gap-1">
            <DateFormat date={lastError.at} />
            <span className="font-mono text-xs break-words">
              {lastError.message}
            </span>
          </AlertDescription>
        </Alert>
      ) : null}
    </Section>
  );
};

const Stats = ({ stats }: { stats: AdminSpamStatus["stats"] }) => {
  const t = useTranslations("admin.moderation.spam.stats");
  const entries = [
    ["caught", stats.caught],
    ["pending", stats.pending],
    ["approved", stats.approved],
    ["rejected", stats.rejected],
  ] as const;

  return (
    <Section desc={t("desc")} title={t("title")}>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {entries.map(([key, value]) => (
          <div className="flex flex-col gap-1" key={key}>
            <dt className="text-muted-foreground text-sm">{t(key)}</dt>
            <dd className="text-foreground text-2xl font-semibold tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
};

const SettingsForm = ({
  canManage,
  onSave,
  settings,
}: {
  canManage: boolean;
  onSave: (
    values: AdminSpamSettingsInput,
  ) => Promise<AdminMutationResult<true>>;
  settings: AdminSpamStatus["settings"];
}) => {
  const t = useTranslations("admin.moderation.spam.form");

  const formSchema = z.object({
    minApprovedPosts: z
      .number()
      .int()
      .min(0)
      .max(SPAM_TRUST_LIMITS.maxApprovedPosts)
      .default(settings.minApprovedPosts),
    minAccountAgeHours: z
      .number()
      .int()
      .min(0)
      .max(SPAM_TRUST_LIMITS.maxAccountAgeHours)
      .default(settings.minAccountAgeHours),
    checkSignUps: z.boolean().default(settings.checkSignUps),
    checkContent: z.boolean().default(settings.checkContent),
    onSpam: z.enum(SPAM_ACTIONS).default(settings.onSpam),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    values,
    form,
  ) => {
    const result = await onSave(values);
    if ("error" in result) {
      toast.error(t("error"), { description: t("error_desc") });

      return;
    }
    form.reset(values);
    toast.success(t("saved"), { description: t("saved_desc") });
  };

  return (
    <Section desc={t("desc")} title={t("title")}>
      <AutoForm
        className="flex flex-col gap-6"
        fields={[
          {
            id: "minApprovedPosts",
            component: props => (
              <AutoFormNumber
                {...props}
                description={t("min_approved_posts_desc")}
                disabled={!canManage}
                label={t("min_approved_posts")}
                min={0}
                step={1}
              />
            ),
          },
          {
            id: "minAccountAgeHours",
            component: props => (
              <AutoFormNumber
                {...props}
                description={t("min_account_age_desc")}
                disabled={!canManage}
                label={t("min_account_age")}
                min={0}
                step={1}
                unitLabel={t("hours")}
              />
            ),
          },
          {
            id: "checkSignUps",
            component: props => (
              <AutoFormSwitch
                {...props}
                description={t("check_sign_ups_desc")}
                disabled={!canManage}
                label={t("check_sign_ups")}
              />
            ),
          },
          {
            id: "checkContent",
            component: props => (
              <AutoFormSwitch
                {...props}
                description={t("check_content_desc")}
                disabled={!canManage}
                label={t("check_content")}
              />
            ),
          },
          {
            id: "onSpam",
            component: props => (
              <AutoFormRadioGroup
                {...props}
                disabled={!canManage}
                label={t("on_spam")}
                labels={SPAM_ACTIONS.map(value => ({
                  description: t(`on_spam_${value}_desc`),
                  label: t(`on_spam_${value}`),
                  value,
                }))}
              />
            ),
          },
        ]}
        formSchema={formSchema}
        id="spam-settings"
        onSubmit={onSubmit}
        submitButtonProps={{
          children: (
            <>
              <SaveIcon aria-hidden="true" />
              {t("submit")}
            </>
          ),
          disabled: !canManage,
        }}
      />
    </Section>
  );
};

/** AdminCP → Moderation → Spam: the service status, what it caught, and the settings. */
export const SpamContent = ({
  canManage,
  onSave,
  status,
}: {
  canManage: boolean;
  onSave: (
    values: AdminSpamSettingsInput,
  ) => Promise<AdminMutationResult<true>>;
  status: AdminSpamStatus;
}) => (
  <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
    <SettingsForm
      canManage={canManage}
      onSave={onSave}
      settings={status.settings}
    />
    <div className="flex flex-col gap-6">
      <ServiceStatus status={status} />
      <Stats stats={status.stats} />
    </div>
  </div>
);
