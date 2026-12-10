import { useQuery, useQueryClient } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import { PageTitle } from "@/components/ui/page-title";
import {
  isRolePurchaseSettled,
  MEMBERSHIPS_QUERY_ROOT,
  membershipsQueryOptions,
  rolePurchaseQueryOptions,
  roleStoreQueryOptions,
} from "@/views/auth/settings/memberships/memberships-api";
import {
  MembershipsList,
  PurchaseStatusAlert,
  RoleStoreList,
} from "@/views/auth/settings/memberships/memberships-content";

import type { MembershipsRouteSearch } from "./route";

import { RouteMessages } from "../i18n/route-messages";
import { MEMBERSHIPS_NAMESPACES } from "./route";

const MembershipsHeading = () => {
  const t = useTranslations("core.memberships");
  const tSettings = useTranslations("core.auth.settings");

  return (
    <PageTitle
      className="mb-0"
      desc={t("desc")}
      h1={t("title")}
      subtitle={tSettings("title")}
    />
  );
};

const PurchaseStatus = ({
  purchaseId,
  userId,
}: {
  purchaseId: string;
  userId: number;
}) => {
  const queryClient = useQueryClient();
  const { data } = useQuery(rolePurchaseQueryOptions({ purchaseId, userId }));
  const settled = isRolePurchaseSettled(data);

  // Once the payment is settled the role list and the store change with it.
  React.useEffect(() => {
    if (!settled) return;
    void queryClient.invalidateQueries({
      queryKey: [...MEMBERSHIPS_QUERY_ROOT, userId],
      predicate: query => query.queryKey[2] !== "purchase",
    });
  }, [queryClient, settled, userId]);

  return <PurchaseStatusAlert purchase={data} />;
};

const MembershipsPanel = ({
  search,
  userId,
}: {
  search: MembershipsRouteSearch;
  userId: number;
}) => {
  const memberships = useQuery(membershipsQueryOptions({ userId }));
  const store = useQuery(roleStoreQueryOptions({ userId }));

  return (
    <>
      <MembershipsHeading />
      {search.purchase ? (
        <PurchaseStatus purchaseId={search.purchase} userId={userId} />
      ) : null}
      <MembershipsList query={memberships} />
      <RoleStoreList query={store} />
    </>
  );
};

/** `/settings/memberships`: the member's temporary roles and the role store. */
export const MembershipsPanelContent = (props: {
  search: MembershipsRouteSearch;
  userId: number;
}) => (
  <RouteMessages namespaces={MEMBERSHIPS_NAMESPACES}>
    <MembershipsPanel {...props} />
  </RouteMessages>
);
