import type { ContentLabelTranslator } from "@vitnode/api/content/admin/labels";
import type { ContentContainerContentDisposal } from "@vitnode/api/content/containers/types";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { contentContainerLabelsFrom } from "@vitnode/api/content/admin/containers";
import React from "react";
import { useLocale, useTranslations } from "use-intl";

import type { RegisteredFrontendContentContainer } from "@/content/admin/registry";
import type { ContentContainerSave } from "@/views/admin/views/containers/container-form-content";
import type { ContentContainerPoliciesSave } from "@/views/admin/views/containers/container-policies-form";
import type { ContentContainerMutationResult } from "@/views/admin/views/containers/container-request";

import { refreshContentAccess } from "@/views/admin/views/access/access-cache";
import { decorateContainers } from "@/views/admin/views/containers/container-display";
import { ContentContainerManager } from "@/views/admin/views/containers/container-manager";
import { invalidateContentContainers } from "@/views/admin/views/containers/container-query";
import {
  contentContainerApiTarget,
  createContentContainer,
  deleteContentContainer,
  moveContentContainer,
  updateContentContainer,
  updateContentContainerPolicies,
  uploadContentContainerIcon,
} from "@/views/admin/views/containers/container-request";

import type { ContentContainerRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { contentContainerRouteQuery } from "./route";

export interface ContentContainerScreenProps extends ContentContainerRouteData {
  entry: RegisteredFrontendContentContainer;
}

const useContentContainerMutations = (
  entry: RegisteredFrontendContentContainer,
) => {
  const queryClient = useQueryClient();

  return React.useMemo(() => {
    const target = contentContainerApiTarget(entry);
    const settle = async (result: ContentContainerMutationResult<null>) => {
      if ("data" in result) {
        // What a container inherits follows the tree.
        if (entry.definition.access.enabled) {
          await refreshContentAccess(queryClient, entry.definition.id);
        }
        await invalidateContentContainers(queryClient, entry.definition.id);
      }

      return result;
    };

    const onSave: ContentContainerSave = async ({ body, id, parentId }) =>
      await settle(
        id === undefined
          ? await createContentContainer(target, {
              ...body,
              name: body.name ?? "",
              parentId: parentId ?? null,
            })
          : await updateContentContainer(target, id, body),
      );

    const onSavePolicies: ContentContainerPoliciesSave = async ({
      id,
      overrides,
    }) =>
      await settle(await updateContentContainerPolicies(target, id, overrides));

    return {
      onDelete: async (id: number, content?: ContentContainerContentDisposal) =>
        await settle(await deleteContentContainer(target, id, content)),
      onMove: async ({
        id,
        ...move
      }: {
        id: number;
        parentId: null | number;
        position: number;
      }) => await settle(await moveContentContainer(target, id, move)),
      onSave,
      onSavePolicies,
      onUploadIcon: async ({ field, file }: { field: string; file: File }) =>
        await uploadContentContainerIcon(target, { field, file }),
    };
  }, [entry, queryClient]);
};

const ContentContainerScreenBody = ({
  entry,
}: {
  entry: RegisteredFrontendContentContainer;
}) => {
  const t = useTranslations();
  const locale = useLocale();
  const query = useQuery(contentContainerRouteQuery(entry));
  const records = React.useMemo(
    () =>
      query.data
        ? decorateContainers(query.data, {
            definition: entry.definition,
            locale,
          })
        : undefined,
    [entry.definition, locale, query.data],
  );
  const mutations = useContentContainerMutations(entry);
  const labels = contentContainerLabelsFrom(
    entry.definition,
    entry.pluginId,
    t as unknown as ContentLabelTranslator,
  );

  return (
    <ContentContainerManager
      definition={entry.definition}
      error={query.error}
      fields={entry.registration.fields}
      icon={entry.registration.icon}
      isPending={query.isPending}
      labels={labels}
      onRetry={() => {
        void query.refetch();
      }}
      pluginId={entry.pluginId}
      records={records}
      settings={entry.registration.settings}
      {...mutations}
    />
  );
};

export const ContentContainerScreenContent = ({
  entry,
  namespaces,
}: ContentContainerScreenProps) => (
  <RouteMessages namespaces={namespaces}>
    <div className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
      <ContentContainerScreenBody entry={entry} />
    </div>
  </RouteMessages>
);
