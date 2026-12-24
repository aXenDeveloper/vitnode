import React from "react";

import type { ContentFrontendRegistry } from "@/content/index";

import type { ContentAdminRouteData } from "../route";
import type { ContentFormScreenData } from "./route";

import { ContentFormHost } from "./host";
import { ContentFormPageSkeleton } from "./page-skeleton";

const ContentFormPageBody = React.lazy(async () =>
  import("./page-body").then(module => ({
    default: module.ContentFormPageBody,
  })),
);

export interface ContentFormScreenProps
  extends ContentAdminRouteData, ContentFormScreenData {
  /** This installation's content types, with their override components. */
  registry: ContentFrontendRegistry;
}

export const ContentFormScreen = ({
  registry,
  ...route
}: ContentFormScreenProps) => {
  const entry = registry.byId(route.contentTypeId);

  if (route.action === "list" || !entry) return null;

  return (
    <ContentFormHost>
      {/* The form's own placeholder, matching what `ContentFormDialog` shows
          while its body arrives. */}
      <React.Suspense
        fallback={
          <ContentFormPageSkeleton
            entry={entry}
            formTitle={route.formTitle}
            labels={route.labels}
            mode={route.action}
          />
        }
      >
        <ContentFormPageBody
          action={route.action}
          entry={entry}
          itemId={route.itemId}
          title={route.formTitle ?? ""}
        />
      </React.Suspense>
    </ContentFormHost>
  );
};
