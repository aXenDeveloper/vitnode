import { useSuspenseQuery } from "@tanstack/react-query";

import {
  adminLegalDraftQueryOptions,
  adminLegalOverviewQueryOptions,
} from "@/views/admin/views/core/system/legal/legal-admin-query";
import { LegalEditor } from "@/views/admin/views/core/system/legal/legal-editor";
import { LegalOverview } from "@/views/admin/views/core/system/legal/legal-overview";

import type { AdminLegalEditorRouteData, AdminLegalRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { ADMIN_LEGAL_NAMESPACES } from "./namespaces";

/** AdminCP → System → Legal documents. */
export const AdminLegalRouteContent = ({
  description,
  title,
}: AdminLegalRouteData) => {
  const { data } = useSuspenseQuery(adminLegalOverviewQueryOptions());

  return (
    <RouteMessages namespaces={ADMIN_LEGAL_NAMESPACES}>
      <div className="flex flex-col gap-6 px-4 py-6 sm:px-6">
        <LegalOverview data={data} description={description} title={title} />
      </div>
    </RouteMessages>
  );
};

/** AdminCP → System → Legal documents → one document's draft. */
export const AdminLegalEditorRouteContent = ({
  kind,
}: AdminLegalEditorRouteData) => {
  const { data: overview } = useSuspenseQuery(adminLegalOverviewQueryOptions());
  const { data: draft } = useSuspenseQuery(adminLegalDraftQueryOptions(kind));

  return (
    <RouteMessages namespaces={ADMIN_LEGAL_NAMESPACES}>
      <div className="flex flex-col gap-6 px-4 py-6 sm:px-6">
        <LegalEditor draft={draft} kind={kind} overview={overview} />
      </div>
    </RouteMessages>
  );
};
