import type { CookieConsentAction } from "@vitnode/api/lib/cookie-consent-state";

import {
  ArrowClockwiseIcon,
  CheckIcon,
  CookieIcon,
  ProhibitIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { openCookieSettings } from "@/lib/cookie-consent/store";
import { getVitNodeConfig } from "@/vitnode.config";

import { useLocale } from "../i18n/locale";
import { retryCookieConsentChoice, submitCookieConsentChoice } from "./actions";
import { useCookieConsent, usePolicyHref } from "./hooks";
import { cookieConsentTextIn } from "./text";

// Sits above the mobile tab bar on phones, and inside the safe area.
const BANNER_CSS = `[data-slot="cookie-banner"]{bottom:max(env(safe-area-inset-bottom,0px),1rem)}@media (width < 40rem){body:has([data-slot="mobile-nav"]) [data-slot="cookie-banner"]{bottom:calc(5rem + max(env(safe-area-inset-bottom,0px),1rem))}}`;

const PolicyLink = ({ children }: { children: React.ReactNode }) => {
  const href = usePolicyHref();
  const className = "text-foreground underline underline-offset-4";

  return /^https:/i.test(href) ? (
    <a
      className={className}
      href={href}
      rel="noopener noreferrer"
      target="_blank"
    >
      {children}
    </a>
  ) : (
    <Link className={className} to={href}>
      {children}
    </Link>
  );
};

/**
 * The first-visit banner: compact and non-blocking, at the bottom of the
 * viewport. "Reject optional" and "Accept all" look the same and sit side by
 * side; "Customize" opens the dialog. It never takes focus and never covers
 * the page with a scrim. Loaded on demand by the consent host.
 */
const CookieBanner = () => {
  const t = useTranslations("core.cookies");
  const queryClient = useQueryClient();
  const locale = useLocale();
  const { config, pendingChoice, resolved } = useCookieConsent();
  const [busy, setBusy] = React.useState<"retry" | CookieConsentAction | null>(
    null,
  );
  const titleId = React.useId();
  const defaultLocale = getVitNodeConfig().i18n.defaultLocale;
  const failed = pendingChoice?.failed === true;

  const choose = async (action: "accept_all" | "reject_optional") => {
    setBusy(action);
    const result = await submitCookieConsentChoice(queryClient, {
      action,
      source: "banner",
    });
    setBusy(null);
    if (result === "saved") {
      toast.success(t("toast.saved.title"), {
        description: t(
          action === "accept_all"
            ? "toast.saved.accepted"
            : "toast.saved.rejected",
        ),
      });
    } else if (result === "stale_policy") {
      toast.info(t("toast.stale.title"), {
        description: t("toast.stale.desc"),
      });
    } else if (action === "accept_all") {
      toast.error(t("toast.failed.title"), {
        description: t("toast.failed.desc"),
      });
    }
  };

  const retry = async () => {
    setBusy("retry");
    const result = await retryCookieConsentChoice(queryClient);
    setBusy(null);
    if (result === "saved") {
      toast.success(t("toast.saved.title"), {
        description: t("toast.saved.rejected"),
      });
    }
  };

  const title =
    cookieConsentTextIn(config?.title, locale, defaultLocale) ??
    t("banner.title");
  const body = cookieConsentTextIn(config?.body, locale, defaultLocale);

  return (
    <>
      <style href="vitnode-cookie-banner" precedence="default">
        {BANNER_CSS}
      </style>
      <section
        aria-labelledby={titleId}
        className="bg-popover text-popover-foreground motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 fixed inset-x-4 z-40 mx-auto flex max-w-3xl flex-col ring-border max-h-[85dvh] gap-3 overflow-y-auto rounded-xl p-4 text-sm leading-relaxed shadow-lg ring-1 sm:flex-row sm:items-end sm:gap-4"
        data-slot="cookie-banner"
      >
        <div className="flex min-w-0 flex-1 gap-3">
          <CookieIcon
            aria-hidden
            className="text-muted-foreground mt-0.5 size-5 shrink-0"
            weight="duotone"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-base font-semibold text-balance" id={titleId}>
              {failed ? t("banner.failed_title") : title}
            </h2>
            <p className="text-muted-foreground text-pretty">
              {failed
                ? t("banner.failed_desc")
                : resolved.stale
                  ? t("banner.stale")
                  : (body ??
                    t.rich("banner.desc", {
                      policy: chunks => <PolicyLink>{chunks}</PolicyLink>,
                    }))}
            </p>
          </div>
        </div>
        {failed ? (
          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            <Button
              isLoading={busy === "retry"}
              onClick={() => {
                void retry();
              }}
              type="button"
            >
              <ArrowClockwiseIcon aria-hidden weight="duotone" />
              {t("actions.retry")}
            </Button>
          </div>
        ) : (
          <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-col sm:items-stretch">
            <div className="col-span-2 grid grid-cols-2 gap-2">
              <Button
                disabled={busy !== null && busy !== "reject_optional"}
                isLoading={busy === "reject_optional"}
                onClick={() => {
                  void choose("reject_optional");
                }}
                type="button"
              >
                <ProhibitIcon aria-hidden weight="duotone" />
                {t("actions.reject_optional")}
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
            </div>
            <Button
              className="col-span-2"
              disabled={busy !== null}
              onClick={openCookieSettings}
              type="button"
              variant="ghost"
            >
              <SlidersHorizontalIcon aria-hidden weight="duotone" />
              {t("actions.customize")}
            </Button>
          </div>
        )}
      </section>
    </>
  );
};

export default CookieBanner;
