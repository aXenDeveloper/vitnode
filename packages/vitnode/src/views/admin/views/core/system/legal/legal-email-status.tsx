import { useTranslations } from "use-intl";

import type { AdminLegalVersion } from "./legal-admin-query";

/**
 * A version's announcement emails in words: how many the provider accepted,
 * were skipped, failed, or are still on their way.
 */
export const LegalEmailStatus = ({
  version,
}: {
  version: AdminLegalVersion;
}) => {
  const t = useTranslations("admin.system.legal.email_status");
  const { accepted, attempted, failed, queued, skipped } = version.deliveries;
  const pending = queued + attempted;

  if (!version.campaign)
    return <span className="text-muted-foreground">{t("none")}</span>;

  return (
    <span className="flex flex-col gap-0.5 text-sm">
      <span>
        {version.campaign.status === "done"
          ? t("done")
          : version.campaign.status === "fanning_out"
            ? t("preparing")
            : t("sending")}
      </span>
      <span className="text-muted-foreground text-xs">
        {t("counts", { accepted, failed, pending, skipped })}
      </span>
    </span>
  );
};
