import React from "react";

import { PageTitle } from "@/components/ui/page-title";

import type { ContentAdminRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";

export interface ContentAdminRouteProps extends ContentAdminRouteData {
  actions?: React.ReactNode;

  children?: React.ReactNode;
}

export const ContentAdminRouteContent = ({
  action,
  actions,
  children,
  description,
  namespaces,
  title,
}: ContentAdminRouteProps) => (
  <RouteMessages namespaces={namespaces}>
    <div className="p-6">
      {/* Only the list gets its heading here. Create and edit screens render
          their own through `ContentFormHeader` or a plugin's custom layout, and
          a second one would put two `h1`s on the page. */}
      {action === "list" ? (
        <PageTitle desc={description} h1={title}>
          {actions}
        </PageTitle>
      ) : null}
      {children}
    </div>
  </RouteMessages>
);
