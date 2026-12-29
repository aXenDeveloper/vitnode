import type {
  CookieConsentAction,
  CookieConsentDuration,
  CookieConsentNecessaryItem,
  CookieConsentStorageItem,
  OptionalCookieConsentPurpose,
} from "@vitnode/api/lib/cookie-consent";

import {
  ArrowClockwiseIcon,
  CheckIcon,
  FloppyDiskIcon,
  ProhibitIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogSurface,
  DialogTitle,
} from "@/components/ui/dialog-surface";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Switch } from "@/components/ui/switch";
import { cookieConsentStore } from "@/lib/cookie-consent/store";
import { getVitNodeConfig } from "@/vitnode.config";

import { useLocale } from "../i18n/locale";
import { submitCookieConsentChoice } from "./actions";
import { useCookieConsent, usePolicyHref } from "./hooks";
import { cookieConsentConfigQueryOptions } from "./query";
import { cookieConsentTextIn } from "./text";

const useDuration = () => {
  const t = useTranslations("core.cookies.duration");

  return (duration: CookieConsentDuration) => {
    if (duration === "session") return t("session");
    if (duration === "persistent") return t("persistent");
    if ("minutes" in duration) return t("minutes", { count: duration.minutes });

    return t("days", { count: duration.days });
  };
};

const StorageList = ({
  items,
}: {
  items: readonly (CookieConsentStorageItem & {
    key?: CookieConsentNecessaryItem["key"];
  })[];
}) => {
  const t = useTranslations("core.cookies");
  const duration = useDuration();
  if (items.length === 0) {
    return <p className="text-muted-foreground">{t("storage.none")}</p>;
  }

  return (
    <ul className="divide-border flex flex-col divide-y">
      {items.map(item => (
        <li
          className="flex flex-col gap-0.5 py-2"
          key={`${item.kind}:${item.name}`}
        >
          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
            <code className="font-mono text-xs break-all">{item.name}</code>
            <span className="text-muted-foreground text-xs">
              {t(`storage.kind.${item.kind}`)} · {duration(item.duration)}
              {item.party === "third" ? ` · ${t("storage.third_party")}` : ""}
            </span>
          </span>
          {item.key ? (
            <span className="text-muted-foreground">
              {t(`storage.necessary.${item.key}`)}
            </span>
          ) : item.purpose ? (
            <span className="text-muted-foreground">{item.purpose}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
};

const PurposeRow = ({
  checked,
  children,
  description,
  disabled,
  id,
  label,
  onCheckedChange,
  summary,
}: {
  checked: boolean;
  children: React.ReactNode;
  description: string;
  disabled?: boolean;
  id: string;
  label: string;
  onCheckedChange?: (checked: boolean) => void;
  summary: string;
}) => (
  <li className="flex flex-col gap-2 rounded-lg border p-3">
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <label className="font-medium" htmlFor={id}>
          {label}
        </label>
        <p className="text-muted-foreground text-pretty" id={`${id}-desc`}>
          {description}
        </p>
      </div>
      <Switch
        aria-describedby={`${id}-desc`}
        checked={checked}
        className="mt-1"
        disabled={disabled}
        id={id}
        onCheckedChange={value => onCheckedChange?.(value)}
      />
    </div>
    <details className="group">
      <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer underline-offset-4 hover:underline">
        {summary}
      </summary>
      <div className="flex flex-col gap-3 pt-2">{children}</div>
    </details>
  </li>
);

/**
 * The preferences dialog: Necessary (locked) and every active purpose with
 * its providers, what they store and for how long. Optional switches start
 * off for a first choice; closing without saving grants nothing. Reject,
 * save and accept take one click each. Loaded on demand by the consent host.
 */
const CookiePreferencesDialog = () => {
  const t = useTranslations("core.cookies");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const locale = useLocale();
  const defaultLocale = getVitNodeConfig().i18n.defaultLocale;
  const policyHref = usePolicyHref();
  const { config, configStatus, dialogOpen, granted, pendingChoice, resolved } =
    useCookieConsent();
  const configQuery = useQuery({
    ...cookieConsentConfigQueryOptions(),
    enabled: configStatus === "error",
  });
  const [busy, setBusy] = React.useState<CookieConsentAction | null>(null);
  const [selected, setSelected] = React.useState<
    Partial<Record<OptionalCookieConsentPurpose, boolean>>
  >(() =>
    Object.fromEntries(
      (pendingChoice?.granted ?? granted).map(purpose => [purpose, true]),
    ),
  );
  const baseId = React.useId();
  const purposes = config?.purposes ?? [];
  const hasGrant = granted.length > 0 || resolved.granted.length > 0;

  const close = () => {
    cookieConsentStore.setDialogOpen(false);
  };

  const choose = async (action: CookieConsentAction) => {
    setBusy(action);
    const result = await submitCookieConsentChoice(queryClient, {
      action,
      purposes: action === "save" ? selected : undefined,
      source: "settings",
    });
    setBusy(null);
    if (result === "saved") {
      toast.success(t("toast.saved.title"), {
        description: t(
          action === "accept_all"
            ? "toast.saved.accepted"
            : action === "save"
              ? "toast.saved.selected"
              : action === "withdraw"
                ? "toast.saved.withdrawn"
                : "toast.saved.rejected",
        ),
      });
      close();
    } else if (result === "stale_policy") {
      toast.info(t("toast.stale.title"), {
        description: t("toast.stale.desc"),
      });
    } else {
      toast.error(t("toast.failed.title"), {
        description: t("toast.failed.desc"),
      });
    }
  };

  const policyLink = (chunks: React.ReactNode) =>
    /^https:/i.test(policyHref) ? (
      <a href={policyHref} rel="noopener noreferrer" target="_blank">
        {chunks}
      </a>
    ) : (
      <Link onClick={close} to={policyHref}>
        {chunks}
      </Link>
    );

  const refuseAction = hasGrant ? "withdraw" : "reject_optional";

  return (
    <DialogSurface
      onOpenChange={open => {
        cookieConsentStore.setDialogOpen(open);
      }}
      open={dialogOpen}
    >
      <DialogContent className="flex flex-col overflow-hidden text-sm leading-relaxed sm:max-w-xl">
        {/* Only the choices scroll: the actions stay in view on a phone. */}
        <div className="-mx-6 -mt-6 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-6 pt-6">
          <DialogHeader className="pe-8">
            <DialogTitle>{t("dialog.title")}</DialogTitle>
            <DialogDescription className="text-pretty">
              {t.rich("dialog.desc", { policy: policyLink })}
            </DialogDescription>
          </DialogHeader>

          {resolved.receipt && resolved.state !== "unknown" ? (
            <p className="bg-muted/60 rounded-md px-3 py-2" role="status">
              {t(`dialog.state.${resolved.state}`, {
                date: format.dateTime(new Date(resolved.receipt.iat * 1000), {
                  dateStyle: "medium",
                }),
                expires: format.dateTime(
                  new Date(resolved.receipt.exp * 1000),
                  {
                    dateStyle: "medium",
                  },
                ),
              })}
            </p>
          ) : null}

          {configStatus === "error" ? (
            <Empty className="border" role="alert">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <WarningCircleIcon aria-hidden weight="duotone" />
                </EmptyMedia>
                <EmptyTitle>{t("load_error.title")}</EmptyTitle>
                <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
              </EmptyHeader>
              <Button
                isLoading={configQuery.isFetching}
                onClick={() => {
                  void configQuery.refetch();
                }}
                type="button"
                variant="outline"
              >
                <ArrowClockwiseIcon aria-hidden weight="duotone" />
                {t("actions.retry")}
              </Button>
            </Empty>
          ) : (
            <ul className="flex flex-col gap-3">
              <PurposeRow
                checked
                description={t("purpose.necessary.desc")}
                disabled
                id={`${baseId}-necessary`}
                label={t("purpose.necessary.title")}
                summary={t("dialog.show_storage", {
                  count: config?.necessary.length ?? 0,
                })}
              >
                <StorageList items={config?.necessary ?? []} />
              </PurposeRow>
              {purposes.map(purpose => {
                const integrations = (config?.integrations ?? []).filter(
                  entry => entry.purposes.includes(purpose.id),
                );

                return (
                  <PurposeRow
                    checked={selected[purpose.id] === true}
                    description={
                      cookieConsentTextIn(
                        purpose.description,
                        locale,
                        defaultLocale,
                      ) ?? t(`purpose.${purpose.id}.desc`)
                    }
                    id={`${baseId}-${purpose.id}`}
                    key={purpose.id}
                    label={t(`purpose.${purpose.id}.title`)}
                    onCheckedChange={value => {
                      setSelected(current => ({
                        ...current,
                        [purpose.id]: value,
                      }));
                    }}
                    summary={t("dialog.show_providers", {
                      count: integrations.length,
                    })}
                  >
                    {integrations.map(integration => (
                      <section
                        aria-label={integration.service}
                        className="bg-muted/40 flex flex-col gap-1 rounded-md p-3"
                        key={integration.id}
                      >
                        <h3 className="font-medium">{integration.service}</h3>
                        <p className="text-muted-foreground text-xs">
                          {t("dialog.provider", {
                            name: integration.provider.name,
                            location: integration.provider.location ?? "none",
                          })}
                          {integration.provider.privacyPolicyUrl ? (
                            <>
                              {" · "}
                              <a
                                className="underline-offset-4 hover:underline"
                                href={integration.provider.privacyPolicyUrl}
                                rel="noopener noreferrer"
                                target="_blank"
                              >
                                {t("dialog.provider_policy")}
                              </a>
                            </>
                          ) : null}
                        </p>
                        <p className="text-pretty">
                          {cookieConsentTextIn(
                            integration.description,
                            locale,
                            defaultLocale,
                          )}
                        </p>
                        <StorageList items={integration.storage} />
                        {integration.cleanup.vendorData ? (
                          <p className="text-muted-foreground text-xs">
                            {integration.cleanup.vendorData}
                          </p>
                        ) : null}
                      </section>
                    ))}
                  </PurposeRow>
                );
              })}
            </ul>
          )}

          {configStatus === "ready" && purposes.length === 0 ? (
            <p className="text-muted-foreground">
              {t("dialog.only_necessary")}
            </p>
          ) : null}
        </div>

        {purposes.length > 0 ? (
          <DialogFooter className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3">
            <Button
              disabled={busy !== null && busy !== refuseAction}
              isLoading={busy === refuseAction}
              onClick={() => {
                void choose(refuseAction);
              }}
              type="button"
            >
              <ProhibitIcon aria-hidden weight="duotone" />
              {t(hasGrant ? "actions.withdraw" : "actions.reject_optional")}
            </Button>
            <Button
              className="order-last col-span-2 sm:order-none sm:col-span-1"
              disabled={busy !== null && busy !== "save"}
              isLoading={busy === "save"}
              onClick={() => {
                void choose("save");
              }}
              type="button"
              variant="outline"
            >
              <FloppyDiskIcon aria-hidden weight="duotone" />
              {t("actions.save")}
            </Button>
            <Button
              disabled={busy !== null && busy !== "accept_all"}
              isLoading={busy === "accept_all"}
              onClick={() => {
                void choose("accept_all");
              }}
              type="button"
            >
              <CheckIcon aria-hidden weight="duotone" />
              {t("actions.accept_all")}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </DialogSurface>
  );
};

export default CookiePreferencesDialog;
