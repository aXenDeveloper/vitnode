import { FREE_TIER_REQUESTS_PER_MINUTE } from "@vitnode/api/lib/ai/ledger";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { AutoForm } from "@/components/form/auto-form";
import { AutoFormSheetFooter } from "@/components/form/auto-form-sheet-footer";
import { AutoFormNullableNumber } from "@/components/form/fields/nullable-number";
import { AutoFormNumber } from "@/components/form/fields/number";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatAiUsd } from "@/lib/ai/format-points";

import type { AdminAiSettingsInput } from "../ai-mutations";
import type { AdminAiSettings } from "../ai-query";

import { fromAiDecimal, toAiDecimal } from "../ai-decimal";

const USD_FORMAT = {
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
} as const;

const SECTIONS = [
  {
    fields: [
      "monthlyBudgetUsd",
      "systemMonthlyBudgetUsd",
      "defaultMonthlyPoints",
    ],
    key: "budget",
  },
  {
    fields: [
      "userRequestsPerMinute",
      "userConcurrency",
      "systemConcurrency",
      "systemRequestsPerMinute",
      "historyRetentionDays",
    ],
    key: "limits",
  },
  { fields: ["altEnabled"], key: "alt" },
] as const;

const isAiOff = (values: { enabled?: boolean }) => values.enabled === false;

const createFormSchema = (data: AdminAiSettings, needsBudget: string) =>
  z
    .object({
      enabled: z.boolean().default(data.enabled),
      monthlyBudgetUsd: z
        .number()
        .min(0)
        .nullable()
        .default(fromAiDecimal(data.monthlyBudgetUsd)),
      systemMonthlyBudgetUsd: z
        .number()
        .min(0)
        .nullable()
        .default(fromAiDecimal(data.systemMonthlyBudgetUsd)),
      defaultMonthlyPoints: z
        .number()
        .min(0)
        .default(Number(data.defaultMonthlyPoints)),
      userRequestsPerMinute: z
        .number()
        .int()
        .min(1)
        .max(600)
        .default(data.userRequestsPerMinute),
      userConcurrency: z
        .number()
        .int()
        .min(1)
        .max(20)
        .default(data.userConcurrency),
      systemConcurrency: z
        .number()
        .int()
        .min(1)
        .max(20)
        .default(data.systemConcurrency),
      systemRequestsPerMinute: z
        .number()
        .int()
        .min(1)
        .max(10_000)
        .default(data.systemRequestsPerMinute),
      historyRetentionDays: z
        .number()
        .int()
        .min(7)
        .max(3650)
        .default(data.historyRetentionDays),
      altEnabled: z.boolean().default(data.altEnabled),
      altBatchSize: z.number().int().min(1).max(100).default(data.altBatchSize),
    })
    .refine(values => !values.altEnabled || values.monthlyBudgetUsd !== null, {
      message: needsBudget,
      path: ["altEnabled"],
    });

type FormSchema = ReturnType<typeof createFormSchema>;

const toInput = (values: z.output<FormSchema>): AdminAiSettingsInput => ({
  altBatchSize: values.altBatchSize,
  altEnabled: values.altEnabled,
  defaultMonthlyPoints: toAiDecimal(values.defaultMonthlyPoints),
  enabled: values.enabled,
  historyRetentionDays: values.historyRetentionDays,
  monthlyBudgetUsd:
    values.monthlyBudgetUsd === null
      ? null
      : toAiDecimal(values.monthlyBudgetUsd, 2),
  systemConcurrency: values.systemConcurrency,
  systemMonthlyBudgetUsd:
    values.systemMonthlyBudgetUsd === null
      ? null
      : toAiDecimal(values.systemMonthlyBudgetUsd, 2),
  systemRequestsPerMinute: values.systemRequestsPerMinute,
  userConcurrency: values.userConcurrency,
  userRequestsPerMinute: values.userRequestsPerMinute,
});

const SettingsSections = ({
  rendered,
  timeZone,
}: {
  rendered: Partial<Record<keyof z.output<FormSchema>, React.ReactNode>>;
  timeZone: string;
}) => {
  const t = useTranslations("admin.ai.settings");
  const headingId = React.useId();

  return (
    <>
      {SECTIONS.filter(section =>
        section.fields.some(id => id in rendered),
      ).map(section => (
        <section
          aria-labelledby={`${headingId}-${section.key}`}
          className="flex flex-col gap-5 border-t pt-6"
          key={section.key}
        >
          <div className="flex flex-col gap-1">
            <h3
              className="text-base font-semibold text-balance"
              id={`${headingId}-${section.key}`}
            >
              {t(`sections.${section.key}`)}
            </h3>
            {section.key === "budget" ? (
              <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
                {t("time_zone", { timeZone })}
              </p>
            ) : null}
          </div>
          {section.fields.map(id => (
            <React.Fragment key={id}>{rendered[id]}</React.Fragment>
          ))}
        </section>
      ))}
    </>
  );
};

export interface AiSettingsFormProps {
  canManage: boolean;
  data: AdminAiSettings;
  onSave: (values: AdminAiSettingsInput) => Promise<AdminMutationResult<true>>;
}

export const AiSettingsFormContent = ({
  canManage,
  data,
  onSave,
}: AiSettingsFormProps) => {
  const t = useTranslations("admin.ai.settings");
  const tError = useTranslations("core.global.errors");
  const locale = useLocale();

  const formSchema = createFormSchema(data, t("alt.needs_budget"));

  const onSubmit: AutoFormOnSubmit<FormSchema> = async (values, formApi) => {
    const result = await onSave(toInput(values));

    if ("error" in result) {
      toast.error(t("save_error.title"), {
        description:
          result.error.status === 400
            ? t("save_error.rejected")
            : tError("internal_server_error"),
      });

      return;
    }

    formApi.reset(formApi.state.values);
    toast.success(t("saved.title"), { description: t("saved.desc") });
  };

  return (
    <AutoForm
      className="flex min-h-0 flex-1 flex-col gap-0"
      fields={[
        {
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("enabled.desc")}
              disabled={!canManage}
              label={t("enabled.label")}
            />
          ),
          id: "enabled",
        },
        {
          component: props => (
            <AutoFormNullableNumber
              {...props}
              description={t("monthly_budget.desc")}
              disabled={!canManage}
              format={USD_FORMAT}
              label={t("monthly_budget.label")}
              min={0}
              orLabel={t("or")}
              step={1}
              toggleLabel={t("no_limit")}
              unitLabel="USD"
            />
          ),
          hidden: isAiOff,
          id: "monthlyBudgetUsd",
        },
        {
          component: props => (
            <AutoFormNullableNumber
              {...props}
              description={t("system_budget.desc")}
              disabled={!canManage}
              format={USD_FORMAT}
              label={t("system_budget.label")}
              min={0}
              orLabel={t("or")}
              step={1}
              toggleLabel={t("no_limit")}
              unitLabel="USD"
            />
          ),
          hidden: isAiOff,
          id: "systemMonthlyBudgetUsd",
        },
        {
          component: props => (
            <AutoFormNumber
              {...props}
              description={t("default_points.desc", {
                usd: formatAiUsd(data.pointsConversion.usdPerPoint, locale),
              })}
              disabled={!canManage}
              label={t("default_points.label")}
              min={0}
              step={1}
              unitLabel={t("points_unit")}
            />
          ),
          hidden: isAiOff,
          id: "defaultMonthlyPoints",
        },
        {
          component: props => (
            <AutoFormNumber
              {...props}
              description={t("requests_per_minute.desc")}
              disabled={!canManage}
              label={t("requests_per_minute.label")}
              max={600}
              min={1}
              step={1}
            />
          ),
          hidden: isAiOff,
          id: "userRequestsPerMinute",
        },
        {
          component: props => (
            <AutoFormNumber
              {...props}
              description={t("user_concurrency.desc")}
              disabled={!canManage}
              label={t("user_concurrency.label")}
              max={20}
              min={1}
              step={1}
            />
          ),
          hidden: isAiOff,
          id: "userConcurrency",
        },
        {
          component: props => (
            <AutoFormNumber
              {...props}
              description={t("system_concurrency.desc")}
              disabled={!canManage}
              label={t("system_concurrency.label")}
              max={20}
              min={1}
              step={1}
            />
          ),
          hidden: isAiOff,
          id: "systemConcurrency",
        },
        {
          component: props => (
            <div className="flex flex-col gap-3">
              <AutoFormNumber
                {...props}
                description={t("system_requests_per_minute.desc")}
                disabled={!canManage}
                label={t("system_requests_per_minute.label")}
                max={10_000}
                min={1}
                step={1}
              />
              {data.systemRequestsPerMinute <= FREE_TIER_REQUESTS_PER_MINUTE ? (
                <Alert variant="warning">
                  <AlertTitle>{t("free_tier.title")}</AlertTitle>
                  <AlertDescription>{t("free_tier.desc")}</AlertDescription>
                </Alert>
              ) : null}
            </div>
          ),
          hidden: isAiOff,
          id: "systemRequestsPerMinute",
        },
        {
          component: props => (
            <AutoFormNumber
              {...props}
              description={t("retention.desc")}
              disabled={!canManage}
              label={t("retention.label")}
              max={3650}
              min={7}
              step={1}
              unitLabel={t("days_unit")}
            />
          ),
          hidden: isAiOff,
          id: "historyRetentionDays",
        },
        {
          children: [
            {
              component: props => (
                <AutoFormNumber
                  {...props}
                  description={t("alt.batch_size.desc")}
                  disabled={!canManage}
                  label={t("alt.batch_size.label")}
                  max={100}
                  min={1}
                  step={1}
                />
              ),
              id: "altBatchSize",
            },
          ],
          component: props => (
            <AutoFormSwitch
              {...props}
              description={t("alt.enabled.desc")}
              disabled={!canManage}
              label={t("alt.enabled.label")}
            />
          ),
          // Saving refuses this pair even with AI off, so its error needs a field.
          hidden: values =>
            isAiOff(values) &&
            !(values.altEnabled && values.monthlyBudgetUsd === null),
          id: "altEnabled",
        },
      ]}
      formSchema={formSchema}
      layout={rendered => (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-4 py-5">
            {rendered.enabled}
            <SettingsSections rendered={rendered} timeZone={data.timeZone} />
          </div>
          <AutoFormSheetFooter
            disabled={!canManage}
            submitLabel={t("submit")}
          />
        </>
      )}
      onSubmit={onSubmit}
    />
  );
};
