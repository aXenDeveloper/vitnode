import {
  ArchiveIcon,
  ArrowClockwiseIcon,
  ListBulletsIcon,
  PlusIcon,
} from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ProfileFieldEditorState } from "@/views/admin/views/core/users/profile-fields/profile-fields-content";
import type { AdminProfileFieldsView } from "@/views/admin/views/core/users/profile-fields/profile-fields-query";

import {
  AdminStaffPermissionGate,
  useAdminStaffPermission,
} from "@/components/staff-permission/provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { PageTitle } from "@/components/ui/page-title";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TablePendingSkeleton } from "@/tanstack/pending/shapes";
import { ADMIN_PROFILE_FIELD_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import { prepareCategorySheet } from "@/views/admin/views/core/users/profile-fields/profile-category-drawer";
import { ProfileFieldsContent } from "@/views/admin/views/core/users/profile-fields/profile-fields-content";
import { searchAdminRolesInBrowser } from "@/views/admin/views/core/users/roles/roles-query";

import type { AdminProfileFieldsRouteData } from "./route";

import { RouteMessages } from "../../i18n/route-messages";
import { useAdminIdentity } from "../identity";
import {
  adminProfileFieldsQuery,
  useAdminProfileFieldMutations,
} from "./query";
import { ADMIN_PROFILE_FIELDS_NAMESPACES } from "./route";

const ProfileFieldsScreen = ({
  description,
  title,
}: AdminProfileFieldsRouteData) => {
  const t = useTranslations("admin.profile_fields");
  const adminUserId = useAdminIdentity();
  const [view, setView] = React.useState<AdminProfileFieldsView>("current");
  const query = useQuery({
    ...adminProfileFieldsQuery(adminUserId, view),
    placeholderData: keepPreviousData,
  });
  const mutations = useAdminProfileFieldMutations();
  const canManage = useAdminStaffPermission(
    ADMIN_PROFILE_FIELD_PERMISSIONS.manage,
  );
  const canDelete = useAdminStaffPermission(
    ADMIN_PROFILE_FIELD_PERMISSIONS.delete,
  );
  const [editor, setEditor] = React.useState<null | ProfileFieldEditorState>(
    null,
  );

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageTitle desc={description} h1={title}>
        <AdminStaffPermissionGate {...ADMIN_PROFILE_FIELD_PERMISSIONS.manage}>
          <Button
            disabled={!query.data || query.isPlaceholderData}
            onClick={() => {
              setView("current");
              setEditor({ mode: "category" });
            }}
            onFocus={prepareCategorySheet}
            onPointerDown={prepareCategorySheet}
          >
            <PlusIcon aria-hidden />
            {t("categories.create")}
          </Button>
        </AdminStaffPermissionGate>
      </PageTitle>

      <Tabs
        onValueChange={(value: unknown) => {
          if (value === "current" || value === "archived") setView(value);
        }}
        value={view}
      >
        <TabsList aria-label={t("views.label")}>
          <TabsTrigger value="current">
            <ListBulletsIcon aria-hidden weight="duotone" />
            {t("views.current")}
          </TabsTrigger>
          <TabsTrigger value="archived">
            <ArchiveIcon aria-hidden weight="duotone" />
            {t("views.archived")}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {query.isError && query.data ? (
        <Alert variant="warning">{t("refresh_error")}</Alert>
      ) : null}

      {query.isPending ? (
        <TablePendingSkeleton />
      ) : query.data ? (
        <div aria-busy={query.isFetching}>
          <ProfileFieldsContent
            categories={query.data.categories}
            editor={editor}
            fields={query.data.edges}
            onEditorChange={setEditor}
            total={query.data.totalAll}
            {...mutations}
            onReorder={async (ids, categoryId) => {
              await mutations.onReorder(ids, categoryId);
              toast.success(t("reorder.success"), {
                description: t("reorder.success_desc"),
              });
            }}
            permissions={{
              canDelete: canDelete && !query.isPlaceholderData,
              canManage: canManage && !query.isPlaceholderData,
            }}
            searchRoles={searchAdminRolesInBrowser}
            view={view}
          />
        </div>
      ) : (
        <Empty role="alert">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ArchiveIcon aria-hidden weight="duotone" />
            </EmptyMedia>
            <EmptyTitle>{t("load_error.title")}</EmptyTitle>
            <EmptyDescription>{t("load_error.desc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              isLoading={query.isFetching}
              onClick={() => {
                void query.refetch();
              }}
              variant="outline"
            >
              <ArrowClockwiseIcon aria-hidden />
              {t("load_error.retry")}
            </Button>
          </EmptyContent>
        </Empty>
      )}
    </div>
  );
};

export const AdminProfileFieldsRouteContent = (
  props: AdminProfileFieldsRouteData,
) => (
  <RouteMessages namespaces={ADMIN_PROFILE_FIELDS_NAMESPACES}>
    <ProfileFieldsScreen {...props} />
  </RouteMessages>
);
