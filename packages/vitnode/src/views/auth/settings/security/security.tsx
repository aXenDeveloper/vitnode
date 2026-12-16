import { useTranslations } from "use-intl";

import { SettingsPageHeading } from "../settings-page-heading";

export const SecuritySettings = ({
  children,
}: {
  children?: React.ReactNode;
}) => {
  const t = useTranslations("core.auth.settings.nav");

  return (
    <>
      <SettingsPageHeading page="security" title={t("security")} />
      {children}
    </>
  );
};
