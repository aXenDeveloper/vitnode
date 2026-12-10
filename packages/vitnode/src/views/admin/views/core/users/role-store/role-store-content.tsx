import { Link } from "@tanstack/react-router";
import {
  ExternalLinkIcon,
  PackageIcon,
  PencilIcon,
  PlusIcon,
  ReceiptIcon,
  StoreIcon,
  Trash2Icon,
} from "lucide-react";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type { RoleSearch } from "@/components/form/fields/input-roles";
import type { DataTableNavigation } from "@/components/table/navigation";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { UserOptionRow } from "@/components/form/fields/input-users";
import { RoleFormat } from "@/components/role-format";
import { ContentDataTable } from "@/components/table/content";
import { DataTableNavigationProvider } from "@/components/table/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormFieldsPendingSkeleton } from "@/tanstack/pending";

import type { RolePackageFormProps } from "./role-package-form";
import type {
  AdminRolePackage,
  AdminRolePurchase,
  AdminRolePurchasesPage,
  AdminRolePurchaseStatus,
} from "./role-store-api";

import { ADMIN_ROLE_PURCHASE_STATUSES } from "./role-store-api";

const RolePackageForm = React.lazy(
  async () => await import("./role-package-form"),
);

/** Where the payments setup is documented. */
export const ROLE_STORE_PAYMENTS_DOCS_HREF = "/docs/dev/payments";

const STATIC_NAVIGATION: DataTableNavigation = {
  navigate: () => undefined,
  searchParams: new URLSearchParams(),
};

const STATUS_VARIANT: Record<
  AdminRolePurchaseStatus,
  "destructive" | "outline" | "secondary" | "success"
> = {
  expired: "outline",
  failed: "destructive",
  paid: "success",
  pending: "secondary",
};

/** A price in minor units, in its currency and the viewer's locale. */
export const RolePrice = ({
  amount,
  currency,
}: {
  amount: number;
  currency: string;
}) => {
  const format = useFormatter();

  return (
    <span className="tabular-nums">
      {format.number(amount / 100, {
        currency: currency.toUpperCase(),
        style: "currency",
      })}
    </span>
  );
};

/** Shown on the Store tab while no payment provider is configured. */
export const RoleStoreDisabledContent = () => {
  const t = useTranslations("admin.role_automation.store.disabled");

  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <StoreIcon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>{t("title")}</EmptyTitle>
        <EmptyDescription>{t("desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          nativeButton={false}
          render={
            <a
              href={ROLE_STORE_PAYMENTS_DOCS_HREF}
              rel="noreferrer"
              target="_blank"
            />
          }
          size="sm"
          variant="outline"
        >
          <ExternalLinkIcon aria-hidden="true" />
          {t("docs")}
        </Button>
      </EmptyContent>
    </Empty>
  );
};

type PackageSheetState =
  | { mode: "create" }
  | { mode: "edit"; pkg: AdminRolePackage };

export interface RoleStoreContentProps {
  onDelete: (id: number) => Promise<AdminMutationResult<true>>;
  onSave: RolePackageFormProps["onSave"];
  packages: AdminRolePackage[];
  providers: { id: string; name: string }[];
  purchases: AdminRolePurchasesPage;
  searchRoles: RoleSearch;
}

const SectionTitle = ({
  action,
  desc,
  icon: Icon,
  title,
}: {
  action?: React.ReactNode;
  desc: string;
  icon: React.ElementType<{ className?: string }>;
  title: string;
}) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <div className="flex flex-col gap-1">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-balance">
        <Icon aria-hidden="true" className="text-muted-foreground size-5" />
        {title}
      </h2>
      <p className="text-muted-foreground text-sm leading-relaxed text-pretty">
        {desc}
      </p>
    </div>
    {action}
  </div>
);

/** The Store tab: what members can buy, and what they bought. */
export const RoleStoreContent = ({
  onDelete,
  onSave,
  packages,
  providers,
  purchases,
  searchRoles,
}: RoleStoreContentProps) => {
  const t = useTranslations("admin.role_automation.store");
  const tSlots = useTranslations("admin.role_automation.grants.slots");
  const format = useFormatter();
  const [sheet, setSheet] = React.useState<PackageSheetState>({
    mode: "create",
  });
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [openDeleting, setDeleting] = React.useState<AdminRolePackage | null>(
    null,
  );
  const deleting = useLastPresent(openDeleting);
  const providerName = (id: null | string) =>
    id === null
      ? t("packages.provider_first")
      : (providers.find(provider => provider.id === id)?.name ?? id);

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4">
        <SectionTitle
          action={
            <Button
              onClick={() => {
                setSheet({ mode: "create" });
                setSheetOpen(true);
              }}
            >
              <PlusIcon aria-hidden="true" />
              {t("packages.create")}
            </Button>
          }
          desc={t("packages.desc")}
          icon={PackageIcon}
          title={t("packages.title")}
        />
        <DataTableNavigationProvider value={STATIC_NAVIGATION}>
          <ContentDataTable<AdminRolePackage>
            columns={[
              {
                id: "role",
                cell: ({ row }) => (
                  <div className="flex flex-col gap-1">
                    <RoleFormat role={row.role} />
                    <span className="text-muted-foreground text-xs">
                      {tSlots(row.slot)}
                    </span>
                  </div>
                ),
                header: t("packages.columns.role"),
              },
              {
                accessorKey: "durationDays",
                cell: ({ row }) => (
                  <span className="tabular-nums">
                    {t("packages.days", { days: row.durationDays })}
                  </span>
                ),
                header: t("packages.columns.duration"),
              },
              {
                accessorKey: "amount",
                cell: ({ row }) => (
                  <RolePrice amount={row.amount} currency={row.currency} />
                ),
                header: t("packages.columns.price"),
              },
              {
                accessorKey: "providerId",
                cell: ({ row }) => (
                  <span className="text-sm">
                    {providerName(row.providerId)}
                  </span>
                ),
                header: t("packages.columns.provider"),
              },
              {
                accessorKey: "enabled",
                cell: ({ row }) =>
                  row.enabled ? (
                    <Badge variant="success">{t("packages.enabled")}</Badge>
                  ) : (
                    <Badge variant="secondary">{t("packages.disabled")}</Badge>
                  ),
                header: t("packages.columns.status"),
              },
              {
                accessorKey: "activeHolders",
                cell: ({ row }) => (
                  <span className="tabular-nums">{row.activeHolders}</span>
                ),
                header: t("packages.columns.holders"),
              },
              {
                accessorKey: "sales",
                cell: ({ row }) => (
                  <span className="tabular-nums">{row.sales}</span>
                ),
                header: t("packages.columns.sales"),
              },
              {
                align: "right",
                cell: ({ row }) => (
                  <div
                    aria-label={t("packages.actions_label")}
                    className="flex justify-end gap-1"
                    role="group"
                  >
                    <TooltipWithContent text={t("packages.edit")}>
                      <Button
                        aria-label={t("packages.edit")}
                        onClick={() => {
                          setSheet({ mode: "edit", pkg: row });
                          setSheetOpen(true);
                        }}
                        size="icon"
                        variant="ghost"
                      >
                        <PencilIcon aria-hidden="true" />
                      </Button>
                    </TooltipWithContent>
                    <TooltipWithContent text={t("packages.delete.button")}>
                      <Button
                        aria-label={t("packages.delete.button")}
                        onClick={() => {
                          setDeleting(row);
                        }}
                        size="icon"
                        variant="destructive"
                      >
                        <Trash2Icon aria-hidden="true" />
                      </Button>
                    </TooltipWithContent>
                  </div>
                ),
                className: "w-24",
                header: "",
                id: "actions",
              },
            ]}
            customNoResults={{
              description: t("packages.empty_desc"),
              icon: <PackageIcon />,
              title: t("packages.empty_title"),
            }}
            edges={packages}
            id="role-packages-table"
            order={{ defaultOrder: { column: "durationDays", order: "asc" } }}
          />
        </DataTableNavigationProvider>
      </section>

      <section className="flex flex-col gap-4">
        <SectionTitle
          desc={t("purchases.desc")}
          icon={ReceiptIcon}
          title={t("purchases.title")}
        />
        <ContentDataTable<AdminRolePurchase>
          columns={[
            {
              id: "user",
              cell: ({ row }) => <UserOptionRow user={row.user} />,
              header: t("purchases.columns.user"),
            },
            {
              id: "role",
              cell: ({ row }) =>
                row.role ? (
                  <div className="flex flex-col gap-1">
                    <RoleFormat role={row.role} />
                    <span className="text-muted-foreground text-xs">
                      {t("packages.days", { days: row.durationDays })}
                    </span>
                  </div>
                ) : (
                  <span className="text-muted-foreground text-sm">
                    {t("purchases.role_deleted")}
                  </span>
                ),
              header: t("purchases.columns.role"),
            },
            {
              accessorKey: "amount",
              cell: ({ row }) => (
                <RolePrice amount={row.amount} currency={row.currency} />
              ),
              header: t("purchases.columns.amount"),
            },
            {
              accessorKey: "status",
              cell: ({ row }) => (
                <Badge variant={STATUS_VARIANT[row.status]}>
                  {t(`purchases.statuses.${row.status}`)}
                </Badge>
              ),
              header: t("purchases.columns.status"),
            },
            {
              accessorKey: "grantId",
              cell: ({ row }) =>
                row.grantId === null ? (
                  <span className="text-muted-foreground text-sm">
                    {row.status === "paid"
                      ? t("purchases.not_granted")
                      : t("purchases.no_grant")}
                  </span>
                ) : (
                  <Link
                    className="text-sm underline-offset-4 hover:underline"
                    search={{ search: row.user.name }}
                    to="/admin/core/users/roles/temporary"
                  >
                    {t("purchases.view_grant")}
                  </Link>
                ),
              header: t("purchases.columns.grant"),
            },
            {
              accessorKey: "createdAt",
              cell: ({ row }) => (
                <span className="tabular-nums">
                  {format.dateTime(new Date(row.createdAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
              ),
              header: t("purchases.columns.date"),
            },
          ]}
          customNoResults={{
            description: t("purchases.empty_desc"),
            icon: <ReceiptIcon />,
            title: t("purchases.empty_title"),
          }}
          edges={purchases.edges}
          filters={[
            {
              id: "status",
              label: t("purchases.columns.status"),
              options: ADMIN_ROLE_PURCHASE_STATUSES.map(value => ({
                label: t(`purchases.statuses.${value}`),
                value,
              })),
              single: { allLabel: t("purchases.all_statuses") },
            },
          ]}
          id="role-purchases-table"
          order={{ defaultOrder: { column: "createdAt", order: "desc" } }}
          pageInfo={purchases.pageInfo}
        />
      </section>

      <Sheet onOpenChange={setSheetOpen} open={sheetOpen}>
        <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetHeader className="border-b pe-14">
            <SheetTitle className="text-balance">
              {sheet.mode === "edit"
                ? t("form.edit_title")
                : t("form.create_title")}
            </SheetTitle>
            <SheetDescription className="leading-relaxed text-pretty">
              {t("form.sheet_desc")}
            </SheetDescription>
          </SheetHeader>
          <React.Suspense
            fallback={<FormFieldsPendingSkeleton footer="sheet" />}
          >
            <RolePackageForm
              key={sheet.mode === "edit" ? sheet.pkg.id : "new"}
              onSave={onSave}
              onSaved={() => {
                setSheetOpen(false);
              }}
              pkg={sheet.mode === "edit" ? sheet.pkg : undefined}
              providers={providers}
              searchRoles={searchRoles}
            />
          </React.Suspense>
        </SheetContent>
      </Sheet>

      <ConfirmActionAlertDialog
        description={t("packages.delete.desc")}
        icon={<Trash2Icon />}
        onOpenChange={open => {
          if (!open) setDeleting(null);
        }}
        onSubmit={async ({ onClose }) => {
          if (!deleting) return;
          const result = await onDelete(deleting.id);
          if ("error" in result) {
            toast.error(t("packages.delete.error"), {
              description: t("packages.delete.error_desc"),
            });

            return;
          }
          toast.success(t("packages.delete.success"), {
            description: t("packages.delete.success_desc"),
          });
          onClose();
        }}
        open={openDeleting !== null}
        submitVariant="destructive"
        textSubmit={
          <>
            <Trash2Icon aria-hidden="true" />
            {t("packages.delete.button")}
          </>
        }
        title={t("packages.delete.title")}
      />
    </div>
  );
};
