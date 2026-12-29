import {
  CookieIcon,
  SlidersHorizontalIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { manifest } from "@vitnode/api/manifest";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import {
  cookieConsentStore,
  openCookieSettings,
} from "@/lib/cookie-consent/store";
import { fetcherClient } from "@/lib/fetcher-client";
import { useCookieConsent } from "@/tanstack/cookie-consent/hooks";

import { SettingsGroup, SettingsRow } from "../settings-group";

/**
 * Account → Privacy: this browser's cookie choice. It belongs to the browser,
 * not the account, so it is the same signed in or out and is never copied to
 * another device. Opens the preferences dialog, or forgets the choice.
 */
export const CookiesGroup = () => {
  const t = useTranslations("core.auth.settings.privacy.cookies");
  const tPurpose = useTranslations(
    "core.auth.settings.privacy.cookies.purpose",
  );
  const { configStatus, granted, resolved } = useCookieConsent();
  const [isForgetting, setIsForgetting] = React.useState(false);

  const summary =
    configStatus !== "ready"
      ? t("state.loading")
      : resolved.state === "unknown" || resolved.state === "expired"
        ? t("state.unknown")
        : granted.length === 0
          ? t("state.necessary_only")
          : t("state.allowed", {
              purposes: granted.map(purpose => tPurpose(purpose)).join(", "),
            });

  const forget = async () => {
    setIsForgetting(true);
    cookieConsentStore.beginChoice({
      action: "withdraw",
      granted: [],
      source: "settings",
    });
    try {
      const response = await fetcherClient({
        plugin: manifest.id,
        method: "delete",
        module: "privacy",
        path: "/consent",
      });
      if (!response.ok) throw new Error(String(response.status));
      cookieConsentStore.confirmChoice();
      toast.success(t("forgotten.title"), { description: t("forgotten.desc") });
    } catch {
      cookieConsentStore.failChoice();
      toast.error(t("forget_failed.title"), {
        description: t("forget_failed.desc"),
      });
    } finally {
      setIsForgetting(false);
    }
  };

  return (
    <SettingsGroup section="cookies" title={t("title")}>
      <SettingsRow
        description={
          <>
            <span className="text-foreground block" role="status">
              {summary}
            </span>
            {t("desc")}
          </>
        }
        icon={CookieIcon}
        label={t("label")}
        stacked
      >
        <div className="flex flex-wrap gap-2">
          <Button onClick={openCookieSettings} type="button" variant="outline">
            <SlidersHorizontalIcon aria-hidden weight="duotone" />
            {t("open")}
          </Button>
          {resolved.receipt ? (
            <Button
              isLoading={isForgetting}
              onClick={() => {
                void forget();
              }}
              type="button"
              variant="ghost"
            >
              <TrashIcon aria-hidden weight="duotone" />
              {t("forget")}
            </Button>
          ) : null}
        </div>
      </SettingsRow>
    </SettingsGroup>
  );
};
