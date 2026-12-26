import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useTranslations } from "use-intl";

import { membershipsQueryOptions } from "@/views/auth/settings/memberships/memberships-api";
import { MembershipsList } from "@/views/auth/settings/memberships/memberships-content";
import { SettingsPageHeading } from "@/views/auth/settings/settings-page-heading";

import { RouteMessages } from "../i18n/route-messages";
import { MEMBERSHIPS_NAMESPACES } from "./route";

const MembershipsPanel = ({ userId }: { userId: number }) => {
  const t = useTranslations("core.memberships");
  const query = useQuery(membershipsQueryOptions({ userId }));
  const router = useRouter();

  return (
    <>
      <SettingsPageHeading
        description={t("desc")}
        page="memberships"
        title={t("title")}
      />
      {Object.hasOwn(router.routesByPath, "/commerce") && (
        <a
          className="text-primary underline-offset-4 hover:underline"
          href="/commerce"
        >
          {t("purchases")}
        </a>
      )}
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
