import { useTranslations } from "use-intl";

/** A read-only profile or account detail. */
export const OverviewFact = ({
  badge,
  label,
  value,
}: {
  badge?: React.ReactNode;
  label: string;
  value: React.ReactNode;
}) => {
  const t = useTranslations("core.auth.settings.overview");

  return (
    <li className="flex min-h-14 min-w-0 flex-col justify-center gap-1.5 py-3 text-sm @sm:flex-row @sm:items-center @sm:justify-between @sm:gap-4">
      <span className="font-medium wrap-anywhere">{label}</span>
      <span className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-2 @sm:max-w-3/5 @sm:justify-end @sm:text-end">
        <span className="min-w-0 wrap-anywhere">{value ?? t("notSet")}</span>
        {badge}
      </span>
    </li>
  );
};
