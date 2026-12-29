import type {
  CookieConsentDuration,
  CookieConsentText,
  OptionalCookieConsentPurpose,
} from "@vitnode/api/lib/cookie-consent";

import {
  ArrowClockwiseIcon,
  CheckCircleIcon,
  FloppyDiskIcon,
  LockSimpleIcon,
  PlugsConnectedIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import {
  COOKIE_CONSENT_LIMITS,
  OPTIONAL_COOKIE_CONSENT_PURPOSES,
} from "@vitnode/api/lib/cookie-consent";
import { multiLangValueSchema } from "@vitnode/api/lib/helpers/multi-lang";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";
import { z } from "zod";

import type { AutoFormOnSubmit } from "@/components/form/auto-form";

import { DateFormat } from "@/components/date-format";
import { AutoForm } from "@/components/form/auto-form";
import { AutoFormStickyFooter } from "@/components/form/auto-form-sticky-footer";
import { AutoFormInput } from "@/components/form/fields/input";
import { AutoFormNumber } from "@/components/form/fields/number";
import { AutoFormSwitch } from "@/components/form/fields/switch";
import { AutoFormTextarea } from "@/components/form/fields/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageTitle } from "@/components/ui/page-title";
import { Separator } from "@/components/ui/separator";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { cookieConsentConfigQueryKey } from "@/tanstack/cookie-consent/query";
import { adminErrorBodyOf } from "@/views/admin/views/core/shared/admin-mutation";

import type { CookieConsentAdmin } from "./cookies-query";

import {
  adminCookieConsentQueryOptions,
  saveAdminCookieConsent,
} from "./cookies-query";

type Integration = CookieConsentAdmin["integrations"][number];

const enabledField = (index: number) => `integration_${String(index)}_enabled`;
const descriptionField = (index: number) =>
  `integration_${String(index)}_description`;
const purposeField = (purpose: OptionalCookieConsentPurpose) =>
  `purpose_${purpose}`;

const text = (max: number, value: CookieConsentText | undefined) =>
  multiLangValueSchema({ maxLength: max }).default(value ?? []);

const nonEmpty = (value: CookieConsentText) =>
  value.some(item => item.value.trim() !== "") ? value : undefined;

const useDuration = () => {
  const t = useTranslations("core.cookies.duration");

  return (duration: CookieConsentDuration) => {
    if (duration === "session") return t("session");
    if (duration === "persistent") return t("persistent");
    if ("minutes" in duration) return t("minutes", { count: duration.minutes });

    return t("days", { count: duration.days });
  };
};

const statusOf = (integration: Integration) =>
  !integration.configured
    ? "needs_configuration"
    : integration.enabled
      ? "enabled"
      : "disabled";

const StatusBadge = ({ integration }: { integration: Integration }) => {
  const t = useTranslations("admin.system.cookies.integrations.status");
  const status = statusOf(integration);

  return (
    <Badge
      variant={
        status === "needs_configuration"
          ? "warning"
          : status === "enabled"
            ? "success"
            : "outline"
      }
    >
      {status === "needs_configuration" ? (
        <WarningIcon aria-hidden weight="duotone" />
      ) : status === "enabled" ? (
        <CheckCircleIcon aria-hidden weight="duotone" />
      ) : null}
      {t(status)}
    </Badge>
  );
};

const Tile = ({ label, value }: { label: string; value: number }) => (
  <Card size="sm">
    <CardContent className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="text-2xl font-semibold tracking-tight tabular-nums">
        <SlidingNumber value={value} />
      </span>
    </CardContent>
  </Card>
);

const Section = ({
  children,
  description,
  title,
}: {
  children: React.ReactNode;
  description?: string;
  title: string;
}) => (
  <section className="flex flex-col gap-4">
    <div className="flex flex-col gap-1">
      <h2 className="text-lg font-semibold text-balance">{title}</h2>
      {description ? (
        <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
          {description}
        </p>
      ) : null}
    </div>
    {children}
  </section>
);

/**
 * AdminCP → System → Cookies & privacy: the purpose registry, the code-
 * registered integrations with their status, the wording per language, the
 * policy link and the choice lifetime. Saves against the loaded revision.
 */
export const CookiesForm = ({
  canManage,
  data,
  description,
  title,
}: {
  canManage: boolean;
  data: CookieConsentAdmin;
  description: string;
  title: string;
}) => {
  const t = useTranslations("admin.system.cookies");
  const tCookies = useTranslations("core.cookies");
  const format = useFormatter();
  const duration = useDuration();
  const queryClient = useQueryClient();
  const [conflict, setConflict] = React.useState(false);
  const { copy } = data.settings;

  const formSchema = z.object({
    title: text(COOKIE_CONSENT_LIMITS.title, copy.title),
    body: text(COOKIE_CONSENT_LIMITS.body, copy.body),
    ...Object.fromEntries(
      OPTIONAL_COOKIE_CONSENT_PURPOSES.map(purpose => [
        purposeField(purpose),
        text(
          COOKIE_CONSENT_LIMITS.purposeDescription,
          copy.purposes?.[purpose],
        ),
      ]),
    ),
    ...Object.fromEntries(
      data.integrations.flatMap((integration, index) => [
        [enabledField(index), z.boolean().default(integration.enabled)],
        [
          descriptionField(index),
          text(
            COOKIE_CONSENT_LIMITS.integrationDescription,
            copy.integrations?.[integration.id],
          ),
        ],
      ]),
    ),
    policyUrl: z
      .string()
      .trim()
      .max(COOKIE_CONSENT_LIMITS.policyUrl)
      .refine(
        value =>
          value === "" ||
          (value.startsWith("/") && !value.startsWith("//")) ||
          /^https:\/\/[^\s/]+/i.test(value),
        { message: t("policy.url_invalid") },
      )
      .default(data.settings.policyUrl ?? ""),
    lifetimeDays: z
      .number()
      .int()
      .min(COOKIE_CONSENT_LIMITS.lifetimeDays.min)
      .max(COOKIE_CONSENT_LIMITS.lifetimeDays.max)
      .default(data.settings.lifetimeDays),
  });

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async submitted => {
    // The schema is built from the registry at runtime, so its keys are not
    // known statically: read the fixed ones through this shape.
    const values = submitted as unknown as {
      body: CookieConsentText;
      lifetimeDays: number;
      policyUrl: string;
      title: CookieConsentText;
    };
    const record = submitted;
    const purposes = Object.fromEntries(
      OPTIONAL_COOKIE_CONSENT_PURPOSES.flatMap(purpose => {
        const value = nonEmpty(
          record[purposeField(purpose)] as CookieConsentText,
        );

        return value ? [[purpose, value]] : [];
      }),
    );
    const integrations = Object.fromEntries(
      data.integrations.flatMap((integration, index) => {
        const value = nonEmpty(
          record[descriptionField(index)] as CookieConsentText,
        );

        return value ? [[integration.id, value]] : [];
      }),
    );
    const result = await saveAdminCookieConsent({
      revision: data.revision,
      settings: {
        enabledIntegrations: data.integrations
          .filter((_, index) => record[enabledField(index)] === true)
          .map(integration => integration.id),
        lifetimeDays: values.lifetimeDays,
        policyUrl: values.policyUrl === "" ? null : values.policyUrl,
        copy: {
          ...(nonEmpty(values.title) ? { title: values.title } : {}),
          ...(nonEmpty(values.body) ? { body: values.body } : {}),
          ...(Object.keys(purposes).length > 0 ? { purposes } : {}),
          ...(Object.keys(integrations).length > 0 ? { integrations } : {}),
        },
      },
    });

    if ("error" in result) {
      const body = adminErrorBodyOf<{ code: string }>(result.error.message);
      if (body?.code === "STALE_REVISION") {
        setConflict(true);

        return;
      }
      toast.error(t("toast.error.title"), {
        description: t("toast.error.desc"),
      });

      return;
    }

    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: adminCookieConsentQueryOptions().queryKey,
      }),
      queryClient.invalidateQueries({ queryKey: cookieConsentConfigQueryKey }),
    ]);
    if (!result.data.changed) {
      toast.info(t("toast.unchanged.title"), {
        description: t("toast.unchanged.desc"),
      });

      return;
    }
    toast.success(t("toast.saved.title"), {
      description:
        result.data.policyVersion === data.policyVersion
          ? t("toast.saved.wording")
          : t("toast.saved.policy"),
    });
  };

  const integrationsOf = (purpose: OptionalCookieConsentPurpose) =>
    data.integrations.filter(
      integration =>
        integration.enabled &&
        integration.configured &&
        integration.purposes.includes(purpose),
    );
  const needsConfiguration = data.integrations.filter(
    integration => !integration.configured,
  ).length;

  return (
    <AutoForm
      className="flex flex-col gap-0"
      fields={[
        {
          id: "title",
          component: props => (
            <AutoFormInput
              {...props}
              label={t("copy.title")}
              multiLang
              tip={t("copy.title_tip")}
            />
          ),
        },
        {
          id: "body",
          component: props => (
            <AutoFormTextarea
              {...props}
              label={t("copy.body")}
              multiLang
              tip={t("copy.body_tip")}
            />
          ),
        },
        ...OPTIONAL_COOKIE_CONSENT_PURPOSES.map(purpose => ({
          id: purposeField(purpose),
          component: (props: React.ComponentProps<typeof AutoFormTextarea>) => (
            <AutoFormTextarea
              {...props}
              label={t("purposes.description", {
                purpose: tCookies(`purpose.${purpose}.title`),
              })}
              multiLang
              placeholder={tCookies(`purpose.${purpose}.desc`)}
              tip={t("purposes.description_tip")}
            />
          ),
        })),
        ...data.integrations.flatMap((integration, index) => [
          {
            id: enabledField(index),
            component: (props: React.ComponentProps<typeof AutoFormSwitch>) => (
              <AutoFormSwitch
                {...props}
                label={t("integrations.enable", {
                  service: integration.service,
                })}
              />
            ),
          },
          {
            id: descriptionField(index),
            component: (
              props: React.ComponentProps<typeof AutoFormTextarea>,
            ) => (
              <AutoFormTextarea
                {...props}
                label={t("integrations.description")}
                multiLang
                placeholder={integration.description}
                tip={t("integrations.description_tip")}
              />
            ),
          },
        ]),
        {
          id: "policyUrl",
          component: props => (
            <AutoFormInput
              {...props}
              label={t("policy.url")}
              placeholder="/privacy"
              tip={t("policy.url_tip")}
            />
          ),
        },
        {
          id: "lifetimeDays",
          component: props => (
            <AutoFormNumber
              {...props}
              label={t("policy.lifetime")}
              tip={t("policy.lifetime_tip", {
                max: COOKIE_CONSENT_LIMITS.lifetimeDays.max,
              })}
              unitLabel={t("policy.days")}
            />
          ),
        },
      ]}
      formSchema={formSchema}
      key={data.revision}
      layout={rendered => (
        <div className="flex flex-col gap-6">
          <PageTitle className="mb-0" desc={description} h1={title} />

          {conflict ? (
            <Alert variant="warning">
              <AlertTitle>{t("conflict.title")}</AlertTitle>
              <AlertDescription className="flex flex-col items-start gap-2">
                {t("conflict.desc")}
                <Button
                  onClick={() => {
                    setConflict(false);
                    void queryClient.invalidateQueries({
                      queryKey: adminCookieConsentQueryOptions().queryKey,
                    });
                  }}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <ArrowClockwiseIcon aria-hidden weight="duotone" />
                  {t("conflict.reload")}
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}

          {canManage ? null : (
            <Alert icon={<LockSimpleIcon aria-hidden weight="duotone" />}>
              <AlertTitle>{t("read_only.title")}</AlertTitle>
              <AlertDescription>{t("read_only.desc")}</AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Tile
              label={t("tiles.purposes")}
              value={data.activePurposes.length}
            />
            <Tile
              label={t("tiles.enabled")}
              value={
                data.integrations.filter(
                  integration => integration.enabled && integration.configured,
                ).length
              }
            />
            <Tile
              label={t("tiles.needs_configuration")}
              value={needsConfiguration}
            />
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {data.activePurposes.length === 0
              ? t("no_banner")
              : t("policy_version", { version: data.policyVersion })}
          </p>

          <Separator />
          <Section description={t("purposes.desc")} title={t("purposes.title")}>
            <ul className="flex flex-col gap-3">
              <li className="flex flex-col gap-1 rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {tCookies("purpose.necessary.title")}
                  </span>
                  <Badge variant="secondary">
                    <LockSimpleIcon aria-hidden weight="duotone" />
                    {t("purposes.always_on")}
                  </Badge>
                </div>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {tCookies("purpose.necessary.desc")}
                </p>
              </li>
              {OPTIONAL_COOKIE_CONSENT_PURPOSES.map(purpose => {
                const active = integrationsOf(purpose);

                return (
                  <li
                    className="flex flex-col gap-3 rounded-lg border p-4"
                    key={purpose}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {tCookies(`purpose.${purpose}.title`)}
                      </span>
                      <Badge
                        variant={active.length > 0 ? "success" : "outline"}
                      >
                        {active.length > 0
                          ? t("purposes.active", {
                              services: format.list(
                                active.map(integration => integration.service),
                              ),
                            })
                          : t("purposes.hidden")}
                      </Badge>
                    </div>
                    {rendered[purposeField(purpose)]}
                  </li>
                );
              })}
            </ul>
          </Section>

          <Separator />
          <Section
            description={t("integrations.desc")}
            title={t("integrations.title")}
          >
            {data.integrations.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {t("integrations.none")}
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.integrations.map((integration, index) => (
                  <li
                    className="flex flex-col gap-3 rounded-lg border p-4"
                    key={integration.id}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="flex flex-wrap items-center gap-2 font-medium">
                          <PlugsConnectedIcon
                            aria-hidden
                            className="text-muted-foreground size-4"
                            weight="duotone"
                          />
                          {integration.service}
                          <StatusBadge integration={integration} />
                        </span>
                        <span className="text-muted-foreground text-sm">
                          {t("integrations.provider", {
                            name: integration.provider.name,
                            id: integration.id,
                            revision: integration.revision,
                          })}
                        </span>
                        <span className="flex flex-wrap gap-1">
                          {integration.purposes.map(purpose => (
                            <Badge key={purpose} variant="secondary">
                              {tCookies(`purpose.${purpose}.title`)}
                            </Badge>
                          ))}
                        </span>
                      </div>
                    </div>
                    {integration.configured ? null : (
                      <Alert variant="warning">
                        <AlertDescription>
                          {t("integrations.needs_configuration_desc")}
                        </AlertDescription>
                      </Alert>
                    )}
                    {rendered[enabledField(index)]}
                    <details className="text-sm">
                      <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer underline-offset-4 hover:underline">
                        {t("integrations.details", {
                          storage: integration.storage.length,
                          events: integration.events.length,
                        })}
                      </summary>
                      <div className="flex flex-col gap-3 pt-3">
                        <ul className="divide-border flex flex-col divide-y">
                          {integration.storage.map(item => (
                            <li
                              className="flex flex-wrap justify-between gap-x-3 py-2"
                              key={`${item.kind}:${item.name}`}
                            >
                              <code className="font-mono text-xs">
                                {item.name}
                              </code>
                              <span className="text-muted-foreground text-xs">
                                {tCookies(`storage.kind.${item.kind}`)} ·{" "}
                                {duration(item.duration)}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {integration.events.length > 0 ? (
                          <p className="text-muted-foreground">
                            {t("integrations.events", {
                              events: integration.events.join(", "),
                            })}
                          </p>
                        ) : null}
                        <p className="text-muted-foreground">
                          {t(
                            `integrations.cleanup.${integration.cleanup.storage}`,
                          )}
                        </p>
                        {rendered[descriptionField(index)]}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Separator />
          <Section description={t("copy.desc")} title={t("copy.section")}>
            {rendered.title}
            {rendered.body}
          </Section>

          <Separator />
          <Section description={t("policy.desc")} title={t("policy.section")}>
            {rendered.policyUrl}
            {rendered.lifetimeDays}
          </Section>

          {canManage ? (
            <AutoFormStickyFooter
              className="-mx-4 px-4 sm:-mx-6 sm:px-6"
              status={
                data.updatedAt ? (
                  <span>
                    {t("last_saved")} <DateFormat date={data.updatedAt} />
                    {data.updatedBy
                      ? ` · ${t("by", { name: data.updatedBy.name })}`
                      : null}
                  </span>
                ) : null
              }
            >
              <FloppyDiskIcon aria-hidden weight="duotone" />
              {t("save")}
            </AutoFormStickyFooter>
          ) : null}
        </div>
      )}
      onSubmit={onSubmit}
    />
  );
};
