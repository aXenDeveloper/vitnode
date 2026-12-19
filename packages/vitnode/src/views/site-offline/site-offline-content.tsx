import type { SiteStatus } from "@vitnode/api/lib/site-status";

import { WrenchIcon } from "@phosphor-icons/react/ssr";
import { pickSiteOfflineMessage } from "@vitnode/api/lib/site-status";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import { RichTextContent } from "@/components/rich-text";
import { FrameDescription, FrameTitle } from "@/components/ui/frame";

import { AuthCard } from "../auth/auth-card";
import { SiteOpening } from "./countdown";

/**
 * The standalone maintenance notice with the site wordmark, localized reason
 * and, when scheduled, the reopening time and optional countdown in the footer.
 */
export const SiteOfflineContent = ({
  className,
  defaultLanguage,
  fetchedAt,
  language,
  logo,
  status,
}: {
  className?: string;
  defaultLanguage?: string;
  fetchedAt?: number;
  language: string;
  logo?: React.ReactNode;
  status: Pick<
    SiteStatus,
    "message" | "opensAt" | "serverNow" | "showCountdown"
  >;
}) => {
  const t = useTranslations("core.site_offline");
  const message = pickSiteOfflineMessage(
    status.message,
    language,
    defaultLanguage,
  );

  return (
    <article
      className={cn("flex w-full max-w-md min-w-0 flex-col gap-7", className)}
    >
      {logo ? (
        <div className="mx-auto flex h-11 max-w-full items-center justify-center [&_svg]:h-full [&_svg]:w-auto">
          {logo}
        </div>
      ) : null}
      <AuthCard
        footer={
          status.opensAt ? (
            <SiteOpening
              fetchedAt={fetchedAt}
              opensAt={status.opensAt}
              serverNow={status.serverNow}
              showCountdown={status.showCountdown}
            />
          ) : null
        }
        form={
          <div className="flex flex-col items-center gap-3 text-center wrap-anywhere">
            <WrenchIcon
              aria-hidden
              className="text-muted-foreground size-10"
              weight="duotone"
            />
            <div className="flex w-full flex-col gap-1">
              {/* `render` puts the text inside the heading. */}
              {/* react-doctor-disable-next-line react-doctor/heading-has-content */}
              <FrameTitle className="text-2xl" render={<h1 />}>
                <span className="sr-only">{t("badge")}. </span>
                {t("title")}
              </FrameTitle>
              {message ? (
                <RichTextContent
                  className="text-muted-foreground text-center text-sm leading-relaxed text-pretty"
                  content={message}
                />
              ) : (
                <FrameDescription>{t("desc")}</FrameDescription>
              )}
            </div>
          </div>
        }
      />
    </article>
  );
};
