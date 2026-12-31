import { useTranslations } from "use-intl";

import { SettingsRow } from "../settings-group";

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
    <SettingsRow className="py-4" label={label} stacked>
      <span className="text-muted-foreground min-w-0 wrap-anywhere">
        {value ?? t("notSet")}
      </span>
      {badge}
    </SettingsRow>
  );
};
