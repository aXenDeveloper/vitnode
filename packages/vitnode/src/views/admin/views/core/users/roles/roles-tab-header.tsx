import { useTranslations } from "use-intl";

import { PageTitle } from "@/components/ui/page-title";

/** The heading of one tab of the Roles page, with the tab's action beside it. */
export const RolesTabHeader = ({
  children,
  tab,
}: {
  /** The tab's main action. */
  children?: React.ReactNode;
  tab: "promotions" | "roles" | "temporary";
}) => {
  const t = useTranslations("admin.role_automation");

  return (
    <PageTitle
      className="mb-0"
      desc={t(`tab_descriptions.${tab}`)}
      h1={t(`tabs.${tab}`)}
    >
      {children}
    </PageTitle>
  );
};
