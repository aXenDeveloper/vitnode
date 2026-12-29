import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "use-intl";

import { membershipsQueryOptions } from "@/views/auth/settings/memberships/memberships-api";
import { MembershipsList } from "@/views/auth/settings/memberships/memberships-content";
import { SettingsPageHeading } from "@/views/auth/settings/settings-page-heading";

import { RouteMessages } from "../i18n/route-messages";
import { MEMBERSHIPS_NAMESPACES } from "./route";

const MembershipsPanel = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.memberships");
  const query = useQuery(membershipsQueryOptions({ userId }));

  return (
    <>
      <SettingsPageHeading
        description={t("desc")}
        page="memberships"
        title={t("title")}
      />
      <MembershipsList query={query} />
    </>
  );
};

/** `/settings/memberships`: the member's temporary roles. */
export const MembershipsPanelContent = ({ userId }: { userId: number }) => (
  <RouteMessages namespaces={MEMBERSHIPS_NAMESPACES}>
    <MembershipsPanel userId={userId} />
  </RouteMessages>
);
