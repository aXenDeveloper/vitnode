import type { ContentLabelTranslator } from "@vitnode/api/content/admin/labels";

import { notFound } from "@tanstack/react-router";
import { contentContainerLabelsFrom } from "@vitnode/api/content/admin/containers";
import { CONTENT_PERMISSIONS } from "@vitnode/api/content/const";
import { createTranslator } from "use-intl";

import type {
  ContentFrontendRegistry,
  RegisteredFrontendContentContainer,
} from "@/content/admin/registry";

import { contentContainerListQuery } from "@/views/admin/views/containers/container-query";
import { contentContainerApiTarget } from "@/views/admin/views/containers/container-request";

import type { AdminScreenContext } from "../screen";

import { intlQueryOptions } from "../../i18n/query";
import { requireAdminPermission } from "../screen";

export const ADMIN_CONTAINERS_NAMESPACES = [
  "admin.settings_editor",
  "core.global",
  "core.access",
  "core.containers",
] as const;

export const contentContainerRouteNamespaces = (pluginId: string): string[] => [
  ...ADMIN_CONTAINERS_NAMESPACES,
  pluginId,
];

export const contentContainerRouteQuery = (
  entry: Pick<RegisteredFrontendContentContainer, "definition" | "pluginId">,
) =>
  contentContainerListQuery({
    definitionId: entry.definition.id,
    target: contentContainerApiTarget(entry),
  });

export interface ContentContainerRouteData {
  adminPath: string;
  definitionId: string;
  description: string | undefined;
  labels: { plural: string; singular: string; title: string };
  namespaces: string[];
  pluginId: string;
  title: string;
}

export const loadContentContainerRoute = async ({
  adminAccess,
  locale,
  queryClient,
  registry,
  segments,
}: AdminScreenContext & {
  registry: ContentFrontendRegistry;
  segments: readonly string[];
}): Promise<ContentContainerRouteData> => {
  const entry = registry.containers.byAdminPath(segments.join("/"));

  if (!entry) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  requireAdminPermission(adminAccess, {
    module: entry.definition.admin.permissionModule,
    permission: CONTENT_PERMISSIONS.view,
    plugin: entry.pluginId,
  });

  const namespaces = contentContainerRouteNamespaces(entry.pluginId);

  const [intl] = await Promise.all([
    queryClient.query({
      ...intlQueryOptions({ locale, namespaces }),
      staleTime: "static",
    }),
    queryClient
      .query({ ...contentContainerRouteQuery(entry), staleTime: "static" })
      .catch(() => undefined),
  ]);

  const t = createTranslator({
    locale,
    messages: intl.messages,
    onError: () => undefined,
  }) as unknown as ContentLabelTranslator;

  const labels = contentContainerLabelsFrom(
    entry.definition,
    entry.pluginId,
    t,
  );

  return {
    adminPath: entry.definition.admin.path,
    definitionId: entry.definition.id,
    description: labels.desc,
    labels: {
      plural: labels.plural,
      singular: labels.singular,
      title: labels.title,
    },
    namespaces,
    pluginId: entry.pluginId,
    title: labels.title,
  };
};
