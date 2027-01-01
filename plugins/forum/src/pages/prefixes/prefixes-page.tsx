import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { PlusIcon } from "@phosphor-icons/react/ssr";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAdminStaffPermission } from "@vitnode/core/components/staff-permission/provider";
import { DataTableNavigationProvider } from "@vitnode/core/components/table/navigation";
import { Button } from "@vitnode/core/components/ui/button";
import { PageTitle } from "@vitnode/core/components/ui/page-title";
import { Sheet } from "@vitnode/core/components/ui/sheet";
import { useLastPresent } from "@vitnode/core/hooks/use-last-present";
import {
  adminBreadcrumb,
  adminIdentityOf,
  requireAdminPermission,
  useAdminIdentity,
  useTableNavigation,
} from "@vitnode/core/tanstack/admin";
import { TablePendingSkeleton } from "@vitnode/core/tanstack/pending";
import { defineAdminRoute } from "@vitnode/core/tanstack/plugin-routes";
import { FormSheetContent } from "@vitnode/core/views/admin/views/core/shared/form-sheet-content";
import React from "react";
import { useTranslations } from "use-intl";

import { staffPermissions } from "@/staff-permissions";

import type { AdminPrefix } from "./prefixes-api";
import type { PrefixesSearch } from "./prefixes-search";

import { PrefixMergeDialog } from "./prefix-merge-dialog";
import {
  adminPrefixKeys,
  prefixForumsQueryOptions,
  prefixPageQueryOptions,
} from "./prefixes-api";
import {
  prefixesQueryOf,
  prefixesSearchFrom,
  prefixesSearchParams,
} from "./prefixes-search";
import { PrefixesTable } from "./prefixes-table";

const PrefixForm = React.lazy(async () => await import("./prefix-form"));

const permissions = staffPermissions.admin.prefixes;

export const route = defineAdminRoute<object, PrefixesSearch>({
  load: async ({ context, search }) => {
    requireAdminPermission(context.adminAccess, permissions.canView);
    const adminUserId = adminIdentityOf(context.adminAccess);
    await Promise.all([
      context.queryClient.query(
        prefixPageQueryOptions(adminUserId, prefixesQueryOf(search)),
      ),
      // Only the forum filter and the form need it; both ask again.
      context.queryClient
        .query(prefixForumsQueryOptions(adminUserId))
        .catch(() => null),
    ]);

    return {};
  },

  head: ({ t }) => ({ title: t("@vitnode/forum.admin.prefixes.title") }),

  breadcrumb: adminBreadcrumb({ segments: ["forum", "prefixes"] }),
});

/** AdminCP → Forum → Prefixes. */
const PrefixesPage = ({
  navigate,
  search,
}: PluginRoutePageProps<object, PrefixesSearch>) => {
  const t = useTranslations("@vitnode/forum.admin.prefixes");
  const adminUserId = useAdminIdentity();
  const queryClient = useQueryClient();
  const query = prefixesQueryOf(search);
  const { data, isFetching } = useQuery({
    ...prefixPageQueryOptions(adminUserId, query),
    placeholderData: keepPreviousData,
  });
  const { data: forums = [] } = useQuery(prefixForumsQueryOptions(adminUserId));
  const canCreate = useAdminStaffPermission(permissions.canCreate);
  const canDelete = useAdminStaffPermission(permissions.canDelete);
  const canEdit = useAdminStaffPermission(permissions.canEdit);
  const canMerge = useAdminStaffPermission(permissions.canMerge);
  const [editing, setEditing] = React.useState<"new" | AdminPrefix | null>(
    null,
  );
  // The sheet keeps its content while it slides away.
  const shown = useLastPresent(editing);
  const edited = shown === "new" ? undefined : (shown ?? undefined);
  const [merging, setMerging] = React.useState<AdminPrefix | null>(null);
  const merged = useLastPresent(merging);
  const navigation = useTableNavigation(
    search,
    navigate,
    prefixesSearchParams,
    prefixesSearchFrom,
  );
  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: adminPrefixKeys.root(adminUserId),
    });
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageTitle className="mb-0" desc={t("desc")} h1={t("title")}>
        {canCreate ? (
          <Button onClick={() => setEditing("new")}>
            <PlusIcon aria-hidden />
            {t("create")}
          </Button>
        ) : null}
      </PageTitle>

      <DataTableNavigationProvider value={navigation}>
        {data ? (
          <div aria-busy={isFetching}>
            <PrefixesTable
              data={data}
              forums={forums}
              isFiltered={
                query.search !== undefined || query.forumIds !== undefined
              }
              onEdit={setEditing}
              onMerge={setMerging}
              onRefresh={refresh}
              permissions={{ canDelete, canEdit, canMerge }}
            />
          </div>
        ) : (
          <TablePendingSkeleton />
        )}
      </DataTableNavigationProvider>

      <Sheet
        onOpenChange={open => {
          if (!open) setEditing(null);
        }}
        open={editing !== null}
      >
        <FormSheetContent
          description={t("form.desc")}
          title={t(edited ? "form.edit_title" : "form.create_title")}
        >
          <PrefixForm
            key={edited?.id ?? "new"}
            onSaved={async () => {
              await refresh();
              setEditing(null);
            }}
            prefix={edited}
          />
        </FormSheetContent>
      </Sheet>

      {merged ? (
        <PrefixMergeDialog
          key={merged.id}
          onMerged={async () => {
            await refresh();
            setMerging(null);
          }}
          onOpenChange={open => {
            if (!open) setMerging(null);
          }}
          open={merging !== null}
          source={merged}
        />
      ) : null}
    </div>
  );
};

export default PrefixesPage;
