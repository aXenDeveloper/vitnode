import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import {
  ArrowUUpLeftIcon,
  CalendarPlusIcon,
  HourglassIcon,
  PlusIcon,
  SealCheckIcon,
  ShieldIcon,
  TrendUpIcon,
} from "@phosphor-icons/react/ssr";
import {
  ROLE_GRANT_EXPIRING_DAYS,
  ROLE_GRANT_STATUSES,
} from "@vitnode/api/lib/shared/role-automation";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useLocale, useNow, useTranslations } from "use-intl";

import type { RoleSearch } from "@/components/form/fields/input-roles";
import type { UserOption } from "@/components/form/fields/input-users";
import type { FilterDataTable } from "@/components/table/filters";
import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { RoleFormat } from "@/components/role-format";
import { resolveRoleName } from "@/components/role-name";
import { ContentDataTable } from "@/components/table/content";
import { useDataTableUrl } from "@/components/table/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";
import { lineIcon } from "@/lib/line-icon";
import { RolesTabHeader } from "@/views/admin/views/core/users/roles/roles-tab-header";

import type { RoleGrantFormProps } from "./role-grant-forms";
import type {
  AdminRoleGrant,
  AdminRoleGrantInput,
  AdminRoleGrantsPage,
} from "./role-grants-api";

import { AdminMemberCell } from "./admin-member-cell";

const RoleGrantForm = React.lazy(
  async () => await import("./role-grant-forms"),
);
const RoleGrantExtendForm = React.lazy(async () => ({
  default: (await import("./role-grant-forms")).RoleGrantExtendForm,
}));

const DAY_MS = 24 * 60 * 60 * 1000;

const SheetFallback = () => (
  <div className="flex flex-1 items-center justify-center">
    <Spinner size="xl" />
  </div>
);

/** "12 Jan 2027 · in 32 days", in the warning color inside the expiring window. */
export const RoleGrantExpiry = ({
  endedAt,
  expiresAt,
}: {
  endedAt?: Date | null | string;
  expiresAt: Date | null | string;
}) => {
  const t = useTranslations("admin.role_automation.grants");
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  if (!expiresAt) return <span>{t("never")}</span>;
  const date = new Date(expiresAt);
  const soon =
    !endedAt &&
    date.getTime() - now.getTime() < ROLE_GRANT_EXPIRING_DAYS * DAY_MS;

  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="tabular-nums">
        {format.dateTime(date, { dateStyle: "medium" })}
      </span>
      {endedAt ? null : (
        <span
          className={
            soon ? "text-warn text-sm" : "text-muted-foreground text-sm"
          }
        >
          {format.relativeTime(date, now)}
        </span>
      )}
    </span>
  );
};

const SOURCE_BADGE: Record<
  AdminRoleGrant["source"],
  {
    className?: string;
    icon: PhosphorIcon;
    variant: "secondary" | "warning";
  }
> = {
  admin: {
    className: cn(FEEDBACK_TONE_TEXT.info, "bg-primary/10 dark:bg-primary/20"),
    icon: ShieldIcon,
    variant: "secondary",
  },
  promotion: { icon: lineIcon(TrendUpIcon), variant: "warning" },
};

/** Where a temporary role came from: staff or a promotion rule. */
export const RoleGrantSourceBadge = ({
  source,
}: {
  source: AdminRoleGrant["source"];
}) => {
  const t = useTranslations("admin.role_automation.grants.sources");

  const { className, icon: Icon, variant } = SOURCE_BADGE[source];

  return (
    <Badge className={className} variant={variant}>
      <Icon aria-hidden="true" data-icon="inline-start" weight="duotone" />
      {t(source)}
    </Badge>
  );
};

export const RoleGrantEndReason = ({
  reason,
}: {
  reason: AdminRoleGrant["endReason"];
}) => {
  const t = useTranslations("admin.role_automation.grants.end_reasons");
  if (!reason) return null;

  return <Badge variant="outline">{t(reason)}</Badge>;
};

/** The extend sheet and the end / keep confirmations of one grant. */
export const useRoleGrantActions = ({
  onEnd,
  onExtend,
}: {
  onEnd: (id: number, keep: boolean) => Promise<AdminMutationResult<true>>;
  onExtend: (id: number, days: number) => Promise<AdminMutationResult<unknown>>;
}) => {
  const t = useTranslations("admin.role_automation.grants");
  const [extending, setExtending] = React.useState<AdminRoleGrant | null>(null);
  const shownExtending = useLastPresent(extending);
  const [ending, setEnding] = React.useState<null | {
    grant: AdminRoleGrant;
    keep: boolean;
  }>(null);
  const shownEnding = useLastPresent(ending);
  const locale = useLocale();
  const endingNames = {
    name: shownEnding?.grant.user.name ?? "",
    role: shownEnding ? resolveRoleName(shownEnding.grant.role, locale) : "",
  };

  const dialogs = (
    <>
      <Sheet
        onOpenChange={open => {
          if (!open) setExtending(null);
        }}
        open={extending !== null}
      >
        <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetHeader className="border-b pe-14">
            <SheetTitle className="text-balance">
              {t("extend.title")}
            </SheetTitle>
            <SheetDescription className="leading-relaxed text-pretty">
              {t("extend.desc")}
            </SheetDescription>
          </SheetHeader>
          <React.Suspense fallback={<SheetFallback />}>
            {shownExtending ? (
              <RoleGrantExtendForm
                key={shownExtending.id}
                onSave={async days => await onExtend(shownExtending.id, days)}
                onSaved={() => {
                  setExtending(null);
                }}
              />
            ) : null}
          </React.Suspense>
        </SheetContent>
      </Sheet>

      <ConfirmActionAlertDialog
        description={
          shownEnding?.grant.slot === "primary"
            ? t(shownEnding.keep ? "keep.desc_primary" : "end.desc_primary", {
                name: endingNames.name,
              })
            : t(
                shownEnding?.keep
                  ? "keep.desc_secondary"
                  : "end.desc_secondary",
                { name: endingNames.name },
              )
        }
        icon={
          shownEnding?.keep ? (
            <SealCheckIcon aria-hidden weight="duotone" />
          ) : (
            <ArrowUUpLeftIcon aria-hidden />
          )
        }
        onOpenChange={open => {
          if (!open) setEnding(null);
        }}
        onSubmit={async ({ onClose }) => {
          if (!ending) return;
          const result = await onEnd(ending.grant.id, ending.keep);
          if ("error" in result) {
            toast.error(ending.keep ? t("keep.error") : t("end.error"), {
              description: t("end.error_desc"),
            });

            return;
          }
          toast.success(ending.keep ? t("keep.success") : t("end.success"), {
            description: ending.keep
              ? t("keep.success_desc", { name: ending.grant.user.name })
              : t("end.success_desc", { name: ending.grant.user.name }),
          });
          onClose();
        }}
        open={ending !== null}
        submitVariant={shownEnding?.keep ? "default" : "destructive"}
        textSubmit={
          shownEnding?.keep ? (
            <>
              <SealCheckIcon aria-hidden="true" weight="duotone" />
              {t("keep.button")}
            </>
          ) : (
            <>
              <ArrowUUpLeftIcon aria-hidden="true" />
              {t("end.button")}
            </>
          )
        }
        title={t(shownEnding?.keep ? "keep.title" : "end.title", endingNames)}
      />
    </>
  );

  const rowActions = (grant: AdminRoleGrant) =>
    grant.endedAt ? null : (
      <div
        aria-label={t("actions_label", { name: grant.user.name })}
        className="flex justify-end gap-1"
        role="group"
      >
        <TooltipWithContent text={t("extend.button")}>
          <Button
            aria-label={t("extend.button")}
            onClick={() => {
              setExtending(grant);
            }}
            size="icon"
            variant="ghost"
          >
            <CalendarPlusIcon aria-hidden="true" weight="duotone" />
          </Button>
        </TooltipWithContent>
        <TooltipWithContent text={t("keep.button")}>
          <Button
            aria-label={t("keep.button")}
            onClick={() => {
              setEnding({ grant, keep: true });
            }}
            size="icon"
            variant="ghost"
          >
            <SealCheckIcon aria-hidden="true" weight="duotone" />
          </Button>
        </TooltipWithContent>
        <TooltipWithContent text={t("end.button")}>
          <Button
            aria-label={t("end.button")}
            onClick={() => {
              setEnding({ grant, keep: false });
            }}
            size="icon"
            variant="destructive"
          >
            <ArrowUUpLeftIcon aria-hidden="true" />
          </Button>
        </TooltipWithContent>
      </div>
    );

  return { dialogs, rowActions };
};

/** The "Grant temporary role" button and its sheet. */
export const GrantRoleAction = ({
  compact = false,
  defaultUser,
  onSave,
  searchRoles,
  searchUsers,
}: Omit<RoleGrantFormProps, "onSaved"> & {
  /** An icon button with a tooltip, for a card header. */
  compact?: boolean;
}) => {
  const t = useTranslations("admin.role_automation.grants");
  const [open, setOpen] = React.useState(false);

  return (
    <>
      {compact ? (
        <TooltipWithContent text={t("create")}>
          <Button
            aria-label={t("create")}
            onClick={() => {
              setOpen(true);
            }}
            size="icon-sm"
            variant="ghost"
          >
            <PlusIcon aria-hidden="true" />
          </Button>
        </TooltipWithContent>
      ) : (
        <Button
          onClick={() => {
            setOpen(true);
          }}
        >
          <PlusIcon aria-hidden="true" />
          {t("create")}
        </Button>
      )}
      <Sheet onOpenChange={setOpen} open={open}>
        <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetHeader className="border-b pe-14">
            <SheetTitle className="text-balance">{t("form.title")}</SheetTitle>
            <SheetDescription className="leading-relaxed text-pretty">
              {t("form.desc")}
            </SheetDescription>
          </SheetHeader>
          <React.Suspense fallback={<SheetFallback />}>
            {open ? (
              <RoleGrantForm
                defaultUser={defaultUser}
                onSave={onSave}
                onSaved={() => {
                  setOpen(false);
                }}
                searchRoles={searchRoles}
                searchUsers={searchUsers}
              />
            ) : null}
          </React.Suspense>
        </SheetContent>
      </Sheet>
    </>
  );
};

export interface RoleGrantsContentProps {
  data: AdminRoleGrantsPage;
  onCreate: (
    values: AdminRoleGrantInput,
  ) => Promise<AdminMutationResult<{ extended: boolean }>>;
  onEnd: (id: number, keep: boolean) => Promise<AdminMutationResult<true>>;
  onExtend: (id: number, days: number) => Promise<AdminMutationResult<unknown>>;
  searchRoles: RoleSearch;
  searchUsers: (search: string) => Promise<UserOption[]>;
}

/** The Temporary roles tab: who holds which role until when, and what comes back. */
export const RoleGrantsContent = ({
  data,
  onCreate,
  onEnd,
  onExtend,
  searchRoles,
  searchUsers,
}: RoleGrantsContentProps) => {
  const t = useTranslations("admin.role_automation.grants");
  const { dialogs, rowActions } = useRoleGrantActions({ onEnd, onExtend });
  const { searchParams } = useDataTableUrl();
  const isFiltered =
    Boolean(searchParams.get("search")) || searchParams.has("status");

  const filters: FilterDataTable[] = [
    {
      id: "status",
      label: t("filters.status"),
      options: ROLE_GRANT_STATUSES.map(value => ({
        label: t(`filters.statuses.${value}`),
        value,
      })),
      single: { allLabel: t("filters.statuses.active") },
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <RolesTabHeader tab="temporary">
        <GrantRoleAction
          onSave={onCreate}
          searchRoles={searchRoles}
          searchUsers={searchUsers}
        />
      </RolesTabHeader>
      <ContentDataTable<AdminRoleGrant>
        columns={[
          {
            id: "user",
            cell: ({ row }) => <AdminMemberCell user={row.user} />,
            header: t("columns.user"),
          },
          {
            id: "role",
            cell: ({ row }) => (
              <div className="flex flex-col gap-1">
                <RoleFormat role={row.role} />
                <span className="text-muted-foreground text-xs">
                  {t(`slots.${row.slot}`)}
                </span>
              </div>
            ),
            header: t("columns.role"),
          },
          {
            id: "source",
            cell: ({ row }) => (
              <div className="flex flex-wrap gap-1">
                <RoleGrantSourceBadge source={row.source} />
                <RoleGrantEndReason reason={row.endReason} />
              </div>
            ),
            header: t("columns.source"),
          },
          {
            accessorKey: "expiresAt",
            cell: ({ row }) => (
              <RoleGrantExpiry
                endedAt={row.endedAt}
                expiresAt={row.expiresAt}
              />
            ),
            header: t("columns.expires"),
          },
          {
            id: "after",
            cell: ({ row }) =>
              row.previousRole ? (
                <RoleFormat role={row.previousRole} />
              ) : (
                <span className="text-muted-foreground text-sm">
                  {t("after_secondary")}
                </span>
              ),
            header: t("columns.after"),
          },
          {
            align: "right",
            cell: ({ row }) => rowActions(row),
            className: "w-36",
            header: "",
            id: "actions",
          },
        ]}
        customNoResults={
          isFiltered
            ? undefined
            : {
                description: t("empty_desc"),
                icon: <HourglassIcon aria-hidden weight="duotone" />,
                title: t("empty_title"),
              }
        }
        edges={data.edges}
        filters={filters}
        id="role-grants-table"
        order={{
          columns: ["expiresAt"],
          defaultOrder: { column: "expiresAt", order: "asc" },
        }}
        pageInfo={data.pageInfo}
        search
        searchPlaceholder={t("search_placeholder")}
      />
      {dialogs}
    </div>
  );
};
