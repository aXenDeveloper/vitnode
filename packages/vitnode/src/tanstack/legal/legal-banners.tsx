import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { legalComparePath, legalVersionPath } from "@vitnode/api/lib/legal";
import { FileTextIcon, XIcon } from "lucide-react";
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

import { invalidateSession, useSessionQuery } from "../auth/session-query";
import { RouteMessages } from "../i18n/route-messages";
import { LEGAL_NAMESPACES } from "./namespaces";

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
 * The legal notice under the site header: an updated Privacy Policy
 * (dismissible per version, never an acceptance). Outstanding Terms get no
 * banner - the member is sent to the acceptance screen instead. Renders
 * nothing for guests or when there is nothing to say.
 *
 * The wrapper carries `data-legal-banners`, so a page that pulls itself under
 * the sticky header can step aside while a notice shows, e.g.
 * `[body:has([data-legal-banners])_&]:mt-0`.
 */
export const LegalBanners = () => {
  const { data } = useSessionQuery();
  const notice = data?.user ? data.legal?.privacyNotice : null;
  if (!notice) return null;

  return (
    <React.Suspense fallback={null}>
      <RouteMessages namespaces={LEGAL_NAMESPACES}>
        <div
          className="relative z-10 container mx-auto flex flex-col gap-3 px-4 pt-4 print:hidden"
          data-legal-banners=""
        >
          <PrivacyNoticeBanner notice={notice} />
        </div>
      </RouteMessages>
    </React.Suspense>
  );
};
