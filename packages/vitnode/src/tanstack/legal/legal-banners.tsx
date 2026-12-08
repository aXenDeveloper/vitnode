import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "@tanstack/react-router";
import { legalComparePath, legalVersionPath } from "@vitnode/api/lib/legal";
import { CheckIcon, FileTextIcon, XIcon } from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatLegalDate } from "@/views/legal/format";
import {
  dismissPrivacyNotice,
  LEGAL_QUERY_ROOT,
} from "@/views/legal/legal-query";

import type { SessionApi } from "../auth/session-api";

import { returnToFor } from "../auth/redirects";
import { invalidateSession, useSessionQuery } from "../auth/session-query";
import { RouteMessages } from "../i18n/route-messages";
import { LEGAL_NAMESPACES } from "./namespaces";
import {
  isTermsAcceptanceRequired,
  TERMS_ACCEPT_PATH,
  termsAcceptHref,
} from "./terms-gate";

const TermsPendingBanner = ({ version }: { version: number }) => {
  const t = useTranslations("core.legal.banner");
  const location = useLocation();

  return (
    <Alert variant="warning">
      <AlertTitle>{t("terms_title")}</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        <span>{t("terms_desc", { version })}</span>
        <span>
          <Button
            nativeButton={false}
            render={<Link to={termsAcceptHref(returnToFor(location))} />}
            size="sm"
          >
            <CheckIcon aria-hidden="true" />
            {t("terms_action", { version })}
          </Button>
        </span>
      </AlertDescription>
    </Alert>
  );
};

const PrivacyNoticeBanner = ({
  notice,
}: {
  notice: NonNullable<NonNullable<SessionApi["legal"]>["privacyNotice"]>;
}) => {
  const t = useTranslations("core.legal.banner");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [isDismissing, setIsDismissing] = React.useState(false);

  const onDismiss = async () => {
    setIsDismissing(true);
    try {
      const ok = await dismissPrivacyNotice(notice.version);
      if (!ok) {
        toast.error(t("dismiss_error_title"), {
          description: t("dismiss_error_desc"),
        });

        return;
      }
      await Promise.all([
        invalidateSession(queryClient),
        queryClient.invalidateQueries({
          queryKey: [...LEGAL_QUERY_ROOT, "member"],
        }),
      ]);
    } finally {
      setIsDismissing(false);
    }
  };

  return (
    <Alert variant="info">
      <AlertTitle>{t("privacy_title")}</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        <span>
          {t(
            notice.isEffective
              ? "privacy_desc_effective"
              : "privacy_desc_upcoming",
            {
              date: formatLegalDate(notice.effectiveAt, locale),
              version: notice.version,
            },
          )}
        </span>
        <span className="flex flex-wrap gap-2">
          <Button
            nativeButton={false}
            render={<Link to={legalVersionPath("privacy", notice.version)} />}
            size="sm"
            variant="outline"
          >
            <FileTextIcon aria-hidden="true" />
            {t("privacy_read")}
          </Button>
          {notice.version > 1 ? (
            <Button
              nativeButton={false}
              render={<Link to={legalComparePath("privacy", notice.version)} />}
              size="sm"
              variant="ghost"
            >
              {t("privacy_changes")}
            </Button>
          ) : null}
          <Button
            isLoading={isDismissing}
            onClick={() => void onDismiss()}
            size="sm"
            variant="ghost"
          >
            <XIcon aria-hidden="true" />
            {t("privacy_dismiss")}
          </Button>
        </span>
      </AlertDescription>
    </Alert>
  );
};

/**
 * The legal notices under the site header: outstanding Terms (persistent,
 * no dismissal - accepting is the only way to clear it) and an updated
 * Privacy Policy (dismissible per version, never an acceptance). Renders
 * nothing for guests or when there is nothing to say.
 *
 * The wrapper carries `data-legal-banners`, so a page that pulls itself under
 * the sticky header can step aside while a notice shows, e.g.
 * `[body:has([data-legal-banners])_&]:mt-0`.
 */
export const LegalBanners = () => {
  const { data } = useSessionQuery();
  const { pathname } = useLocation();
  const legal = data?.user ? data.legal : null;
  if (!legal) return null;

  const terms =
    isTermsAcceptanceRequired(data) &&
    legal.terms.status === "required" &&
    pathname !== TERMS_ACCEPT_PATH
      ? legal.terms.effectiveVersion
      : null;
  const notice = legal.privacyNotice;
  if (terms === null && !notice) return null;

  return (
    <React.Suspense fallback={null}>
      <RouteMessages namespaces={LEGAL_NAMESPACES}>
        <div
          className="relative z-10 container mx-auto flex flex-col gap-3 px-4 pt-4 print:hidden"
          data-legal-banners=""
        >
          {terms === null ? null : <TermsPendingBanner version={terms} />}
          {notice ? <PrivacyNoticeBanner notice={notice} /> : null}
        </div>
      </RouteMessages>
    </React.Suspense>
  );
};
