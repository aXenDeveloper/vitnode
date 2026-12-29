import { PlusIcon } from "@phosphor-icons/react/ssr";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import React from "react";
import { useTranslations } from "use-intl";

import type { DataTableNavigation } from "@/components/table/navigation";

import {
  AdminStaffPermissionGate,
  useAdminStaffPermission,
} from "@/components/staff-permission/provider";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import {
  isAdminMutationError,
} from "@/views/admin/views/core/shared/admin-mutation";
import {
  ADMIN_BAN_PERMISSIONS,
} from "@/views/admin/views/core/shared/admin-permissions";
import { BanCheck } from "@/views/admin/views/core/users/bans/ban-check";
import {
  adminBansQueryOptions,
  adminBansQueryRoot,
  createAdminBan,
  deleteAdminBan,
} from "@/views/admin/views/core/users/bans/bans-api";
import {
  BansTableContent,
} from "@/views/admin/views/core/users/bans/bans-table-content";

import type { AdminTableNavigate } from "../table-search";
import type { AdminBansRouteData } from "./route";
import type {
  AdminBansRouteSearch,
  UncheckedAdminBansSearch,
} from "./route-search";

import { RouteMessages } from "../../i18n/route-messages";
import { ADMIN_BANS_NAMESPACES } from "./route";
import { adminBansSearchFrom, adminBansSearchParams } from "./route-search";

const BanForm = React.lazy(
  async () => await import("@/views/admin/views/core/users/bans/ban-form"),
);

export interface AdminBansRouteProps extends AdminBansRouteData {
  navigate: AdminTableNavigate<AdminBansRouteSearch>;
  search: UncheckedAdminBansSearch;
}

const BansScreen = ({
  description,
  navigate,
  params,
  search,
  title,
}: AdminBansRouteProps) => {
  const t = useTranslations("admin.bans");
  const queryClient = useQueryClient();
  const { data } = useSuspenseQuery(adminBansQueryOptions(params));
  const canManage = useAdminStaffPermission(ADMIN_BAN_PERMISSIONS.manage);
  const [sheetOpen, setSheetOpen] = React.useState(false);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: adminBansQueryRoot });
  };

  const navigation = React.useMemo<DataTableNavigation>(
    () => ({
      navigate: async nextSearch => {
        await navigate({
          resetScroll: false,
          search: adminBansSearchFrom(nextSearch),
        });
      },
      searchParams: adminBansSearchParams(search),
    }),
    [navigate, search],
  );

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageTitle className="mb-0" desc={description} h1={title}>
        <AdminStaffPermissionGate {...ADMIN_BAN_PERMISSIONS.manage}>
          <Button
            onClick={() => {
              setSheetOpen(true);
            }}
          >
            <PlusIcon aria-hidden="true" />
            {t("create")}
          </Button>
        </AdminStaffPermissionGate>
      </PageTitle>

      <BanCheck />

      <DataTableNavigationProvider value={navigation}>
        <BansTableContent
          canManage={canManage}
          data={data}
          onDelete={async id => {
            const result = await deleteAdminBan(id);
            if (!isAdminMutationError(result)) await refresh();

            return result;
          }}
        />
      </DataTableNavigationProvider>

      <Sheet onOpenChange={setSheetOpen} open={sheetOpen}>
        <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetHeader className="border-b pe-14">
            <SheetTitle className="text-balance">
              {t("form.create_title")}
            </SheetTitle>
            <SheetDescription className="leading-relaxed text-pretty">
              {t("form.sheet_desc")}
            </SheetDescription>
          </SheetHeader>
          <React.Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center">
                <Spinner size="xl" />
              </div>
            }
          >
            <BanForm
              onSave={async values => {
                const result = await createAdminBan(values);
                if (!isAdminMutationError(result)) await refresh();

                return result;
              }}
              onSaved={() => {
                setSheetOpen(false);
              }}
            />
          </React.Suspense>
        </SheetContent>
      </Sheet>
    </div>
  );
};

export const AdminBansRouteContent = (props: AdminBansRouteProps) => (
  <RouteMessages namespaces={ADMIN_BANS_NAMESPACES}>
    <BansScreen {...props} />
  </RouteMessages>
);
