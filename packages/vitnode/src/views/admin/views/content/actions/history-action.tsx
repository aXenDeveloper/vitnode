import type { ContentId } from "@vitnode/api/content/ids";

import React from "react";
import { useTranslations } from "use-intl";

import type { ContentFormSpec } from "@/content/admin/spec";

import type { ContentPanelProps } from "./content-panel";

import { ContentPanel } from "./content-panel";

const RevisionHistory = React.lazy(
  async () =>
    await import("./history/revision-history").then(mod => ({
      default: mod.RevisionHistory,
    })),
);

export const HistoryContentPanel = ({
  contentTypeId,
  currentVersion,
  locales,
  id,
  permissionModule,
  pluginId,
  singular,
  spec,
  title,
  ...panel
}: ContentPanelProps & {
  contentTypeId: string;
  currentVersion: number;
  locales?: string[];
  id: ContentId;
  permissionModule: string;
  pluginId: string;
  singular: string;
  spec: ContentFormSpec;
  title: string;
}) => {
  const t = useTranslations("core.content.history");

  return (
    <ContentPanel
      className="sm:max-w-2xl"
      description={t("desc")}
      title={t("title", { name: singular })}
      {...panel}
    >
      <RevisionHistory
        contentTypeId={contentTypeId}
        currentVersion={currentVersion}
        locales={locales}
        id={id}
        permissionModule={permissionModule}
        pluginId={pluginId}
        singular={singular}
        spec={spec}
        title={title}
      />
    </ContentPanel>
  );
};
