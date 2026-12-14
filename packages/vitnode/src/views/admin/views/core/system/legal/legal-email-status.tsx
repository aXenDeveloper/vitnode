import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { AdminLegalVersion } from "./legal-admin-query";

/**
 * A version's announcement emails on one line ("15,850 delivered 3 failed",
 * or "Sending · 120 pending" while it runs) over a bar split into delivered,
 * pending, skipped and failed.
 */
export const LegalEmailStatus = ({
  version,
}: {
  version: AdminLegalVersion;
}) => {
  const t = useTranslations("admin.system.legal.email_status");
  const { accepted, attempted, failed, queued, skipped } = version.deliveries;
  const pending = queued + attempted;
  const total = accepted + pending + skipped + failed;

  if (!version.campaign)
    return <span className="text-muted-foreground text-sm">{t("none")}</span>;

  const parts = [
    { className: "bg-success", value: accepted },
    { className: "bg-primary/50", value: pending },
    { className: "bg-muted-foreground/30", value: skipped },
    { className: "bg-destructive", value: failed },
  ];

  return (
    <span className="flex flex-col gap-1.5">
      <span className="flex flex-wrap items-center gap-x-1.5 text-sm tabular-nums">
        {version.campaign.status === "done" ? (
          <span>{t("delivered", { count: accepted })}</span>
        ) : (
          <>
            <span>
              {version.campaign.status === "fanning_out"
                ? t("preparing")
                : t("sending")}
            </span>
            <span aria-hidden="true" className="text-muted-foreground">
              ·
            </span>
            <span className="text-muted-foreground">
              {t("pending", { count: pending })}
            </span>
          </>
        )}
        {failed > 0 ? (
          <span className="text-destructive">
            {t("failed", { count: failed })}
          </span>
        ) : null}
      </span>
      {total > 0 ? (
        <span
          aria-hidden="true"
          className="bg-muted flex h-1.5 w-full max-w-48 overflow-hidden rounded-full"
        >
          {parts.map(part =>
            part.value > 0 ? (
              <span
                className={cn("h-full", part.className)}
                key={part.className}
                style={{ width: `${(part.value / total) * 100}%` }}
              />
            ) : null,
          )}
        </span>
      ) : null}
    </span>
  );
};
