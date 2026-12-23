import {
  ArrowSquareOutIcon,
  CaretUpDownIcon,
  PencilIcon,
  PlusIcon,
  ShieldIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useDebouncedCallback } from "use-debounce";
import { useLocale, useTranslations } from "use-intl";

import type { AdminMutationResult } from "@/views/admin/views/core/shared/admin-mutation";

import { DateFormat } from "@/components/date-format";
import { RoleFormat } from "@/components/role-format";
import { resolveRoleName } from "@/components/role-name";
import { useAdminStaffPermission } from "@/components/staff-permission/provider";
import { ContentDataTable } from "@/components/table/content";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { ADMIN_ROLE_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";

import type {
  AdminRoleAiAccessQuery,
  AdminRoleFormProps,
} from "./role-form-content";
import type {
  AdminRoleOption,
  AdminRoleRow,
  AdminRoleSearch,
  AdminRolesPage,
} from "./roles-query";

import {
  RoleDeletionImpactAlert,
  useRoleDeletionImpact,
} from "./role-deletion-impact";
import { roleDeletionErrorKey } from "./roles-mutations";
import { ADMIN_ROLES_DEFAULT_ORDER } from "./roles-query";

// The role editor brings its own sidebar, scroll and footer, edge to edge.
const ROLE_DIALOG_CLASS_NAME = "gap-0 overflow-hidden p-0 sm:max-w-5xl";

/** Shaped like the role editor's body and footer, so nothing moves when it loads. */
const RoleSettingsPending = () => (
  <div aria-busy className="@container/role-editor flex flex-col">
    <div className="grid h-[min(42rem,calc(100dvh-min(6rem,12dvh)-9.5rem))] @xl/role-editor:grid-cols-[13rem_minmax(0,1fr)] @3xl/role-editor:grid-cols-[16rem_minmax(0,1fr)]">
      <div className="bg-muted/50 hidden flex-col gap-2 overflow-hidden border-e p-3 @xl/role-editor:flex dark:bg-black/15">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton className="h-9 w-full" key={index} />
        ))}
      </div>
      <div className="flex flex-col gap-4 p-6">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    </div>
    <div className="bg-muted/40 h-15 border-t" />
  </div>
);

const AdminRoleFormDialogContent = React.lazy(async () =>
  import("./role-form-content").then(module => ({
    default: module.AdminRoleFormDialogContent,
  })),
);

export interface RolesAdminTableProps {
  aiAccessQuery?: AdminRoleAiAccessQuery;
  data: AdminRolesPage;
  onDelete: (args: {
    id: number;
    moveToRoleId?: number;
  }) => Promise<AdminMutationResult<unknown>>;
  onSave: AdminRoleFormProps["onSave"];
  onSaved?: () => void;
  searchRoles: AdminRoleSearch;
}

const MoveRolePicker = ({
  excludeId,
  onSelect,
  searchRoles,
  value,
}: {
  excludeId: number;
  onSelect: (role: AdminRoleOption) => void;
  searchRoles: AdminRoleSearch;
  value: AdminRoleOption | null;
}) => {
  const t = useTranslations("core.global");
  const tRole = useTranslations("admin.role.delete");
  const [open, setOpen] = React.useState(false);
  const [options, setOptions] = React.useState<AdminRoleOption[]>([]);
  const [isSearching, setIsSearching] = React.useState(false);

  const runSearch = React.useCallback(
    async (search: string) => {
      setIsSearching(true);
      try {
        setOptions(await searchRoles(search));
      } finally {
        setIsSearching(false);
      }
    },
    [searchRoles],
  );
  const debouncedSearch = useDebouncedCallback(runSearch, 400);

  const visibleOptions = options.filter(option => option.id !== excludeId);

  return (
    <Popover
      onOpenChange={next => {
        setOpen(next);
        if (next) {
          setOptions([]);
          void runSearch("");
        }
      }}
      open={open}
    >
      <PopoverTrigger
        render={
          <Button
            className="w-full justify-start font-normal"
            variant="outline"
          />
        }
      >
        {value ? (
          <RoleFormat className="truncate" role={value} />
        ) : (
          <span className="text-muted-foreground">{tRole("selectRole")}</span>
        )}
        <CaretUpDownIcon aria-hidden className="ms-auto opacity-50" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--anchor-width) min-w-56 p-0">
        <Command shouldFilter={false}>
          <CommandInput
            onValueChange={debouncedSearch}
            placeholder={t("search_placeholder")}
          />
          <CommandList>
            {isSearching && visibleOptions.length === 0 ? (
              <div className="flex items-center justify-center py-6">
                <Spinner />
              </div>
            ) : (
              <>
                <CommandEmpty>{t("results_not_found")}</CommandEmpty>
                <CommandGroup>
                  {visibleOptions.map(role => (
                    <CommandItem
                      key={role.id}
                      onSelect={() => {
                        onSelect(role);
                        setOpen(false);
                      }}
                      value={String(role.id)}
                    >
                      <span
                        className={cn(
                          "size-4 shrink-0 rounded-full border",
                          value?.id === role.id
                            ? "bg-primary border-primary"
                            : "border-input",
                        )}
                      />
                      <RoleFormat className="truncate" role={role} />
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};

const DeleteRoleAction = ({
  onDelete,
  onSaved,
  role,
  searchRoles,
}: {
  onDelete: RolesAdminTableProps["onDelete"];
  onSaved?: () => void;
  role: AdminRoleRow;
  searchRoles: AdminRoleSearch;
}) => {
  const t = useTranslations("admin.role.delete");
  const locale = useLocale();
  const [open, setOpen] = React.useState(false);
  const [target, setTarget] = React.useState<AdminRoleOption | null>(null);
  const [isPending, startTransition] = React.useTransition();

  const hasUsers = role.usersCount > 0;
  const roleName = resolveRoleName(role, locale);
  const isReady = !hasUsers || target != null;
  const { impact, isChecking } = useRoleDeletionImpact({
    enabled: open && isReady,
    moveToRoleId: hasUsers ? target?.id : undefined,
    roleId: role.id,
  });
  const canSubmit =
    isReady && !(hasUsers && isChecking) && impact?.allowed !== false;

  const onConfirm = () => {
    if (!canSubmit) return;

    startTransition(async () => {
      const result = await onDelete({
        id: role.id,
        moveToRoleId: hasUsers ? target?.id : undefined,
      });

      if ("error" in result) {
        toast.error(t("errors.title"), {
          description: t(`errors.${roleDeletionErrorKey(result.error)}`),
        });

        return;
      }

      toast.success(t("success"), {
        description:
          hasUsers && target
            ? t("successDescMoved", {
                count: role.usersCount,
                name: resolveRoleName(target, locale),
              })
            : t("successDesc", { name: roleName }),
      });
      setOpen(false);
      onSaved?.();
    });
  };

  return (
    <AlertDialog onOpenChange={setOpen} open={open}>
      <TooltipWithContent text={t("title")}>
        <AlertDialogTrigger
          render={
            <Button aria-label={t("title")} size="icon" variant="destructive" />
          }
        >
          <TrashIcon aria-hidden weight="duotone" />
        </AlertDialogTrigger>
      </TooltipWithContent>

      <AlertDialogContent
        footer={
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending} variant="link">
              {t("cancel")}
            </AlertDialogCancel>
            <Button
              disabled={!canSubmit || isPending}
              isLoading={isPending}
              onClick={onConfirm}
              type="button"
              variant="destructive"
            >
              <TrashIcon aria-hidden weight="duotone" />
              {t("confirm")}
            </Button>
          </AlertDialogFooter>
        }
        size="sm"
      >
        <AlertDialogHeader>
          <AlertDialogMedia aria-hidden className="text-destructive">
            <TrashIcon aria-hidden weight="duotone" />
          </AlertDialogMedia>
          <AlertDialogTitle>
            {t("question", { name: roleName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {hasUsers
              ? t("descWithUsers", { count: role.usersCount })
              : t("desc")}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {hasUsers && (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t("moveToLabel")}</span>
            <MoveRolePicker
              excludeId={role.id}
              onSelect={setTarget}
              searchRoles={searchRoles}
              value={target}
            />
          </div>
        )}
        <RoleDeletionImpactAlert impact={impact} isChecking={isChecking} />
      </AlertDialogContent>
    </AlertDialog>
  );
};

const EditRoleAction = ({
  aiAccessQuery,
  onSave,
  onSaved,
  role,
}: {
  aiAccessQuery?: AdminRoleAiAccessQuery;
  onSave: RolesAdminTableProps["onSave"];
  onSaved?: () => void;
  role: AdminRoleRow;
}) => {
  const t = useTranslations("admin.role.edit");
  const locale = useLocale();

  return (
    <Dialog>
      <TooltipWithContent text={t("title")}>
        <DialogTrigger
          render={
            <Button aria-label={t("title")} size="icon" variant="ghost" />
          }
        >
          <PencilIcon aria-hidden weight="duotone" />
        </DialogTrigger>
      </TooltipWithContent>

      <DialogContent className={ROLE_DIALOG_CLASS_NAME}>
        <DialogHeader className="border-b px-6 py-4 pe-14">
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="truncate">
            {resolveRoleName(role, locale)}
          </DialogDescription>
        </DialogHeader>

        <React.Suspense fallback={<RoleSettingsPending />}>
          <AdminRoleFormDialogContent
            aiAccessQuery={aiAccessQuery}
            data={role}
            onSave={onSave}
            onSaved={onSaved}
          />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};

const RoleRowActions = ({
  aiAccessQuery,
  onDelete,
  onSave,
  onSaved,
  role,
  searchRoles,
}: {
  aiAccessQuery?: AdminRoleAiAccessQuery;
  onDelete: RolesAdminTableProps["onDelete"];
  onSave: RolesAdminTableProps["onSave"];
  onSaved?: () => void;
  role: AdminRoleRow;
  searchRoles: AdminRoleSearch;
}) => {
  const canEdit = useAdminStaffPermission(ADMIN_ROLE_PERMISSIONS.edit);
  const canEditAdmin = useAdminStaffPermission(
    ADMIN_ROLE_PERMISSIONS.editAdmin,
  );
  const canDelete = useAdminStaffPermission(ADMIN_ROLE_PERMISSIONS.delete);
  const canDeleteAdmin = useAdminStaffPermission(
    ADMIN_ROLE_PERMISSIONS.deleteAdmin,
  );

  const isSystem = role.protected || role.default || role.root || role.guest;
  const showEdit = canEdit && (!role.grantsAdmin || canEditAdmin);
  const showDelete =
    canDelete && !isSystem && (!role.grantsAdmin || canDeleteAdmin);

  if (!showEdit && !showDelete) return null;

  return (
    <div className="flex items-center justify-end gap-1">
      {showEdit && (
        <EditRoleAction
          aiAccessQuery={aiAccessQuery}
          onSave={onSave}
          onSaved={onSaved}
          role={role}
        />
      )}
      {showDelete && (
        <DeleteRoleAction
          onDelete={onDelete}
          onSaved={onSaved}
          role={role}
          searchRoles={searchRoles}
        />
      )}
    </div>
  );
};

/** The header's create button, gated on `roles:can_create`. */
export const CreateRoleAction = ({
  aiAccessQuery,
  onSave,
  onSaved,
}: {
  aiAccessQuery?: AdminRoleAiAccessQuery;
  onSave: RolesAdminTableProps["onSave"];
  onSaved?: () => void;
}) => {
  const t = useTranslations("admin.role.create");

  return (
    <Dialog>
      <DialogTrigger render={<Button />}>
        <PlusIcon aria-hidden />
        {t("title")}
      </DialogTrigger>

      <DialogContent className={ROLE_DIALOG_CLASS_NAME}>
        <DialogHeader className="border-b px-6 py-4 pe-14">
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("desc")}</DialogDescription>
        </DialogHeader>

        <React.Suspense fallback={<RoleSettingsPending />}>
          <AdminRoleFormDialogContent
            aiAccessQuery={aiAccessQuery}
            onSave={onSave}
            onSaved={onSaved}
          />
        </React.Suspense>
      </DialogContent>
    </Dialog>
  );
};

export const RolesAdminTableContent = ({
  aiAccessQuery,
  data,
  onDelete,
  onSave,
  onSaved,
  searchRoles,
}: RolesAdminTableProps) => {
  const t = useTranslations("admin.role.list");

  return (
    <ContentDataTable<AdminRoleRow>
      columns={[
        {
          accessorKey: "name",
          cell: ({ row }) => <RoleFormat role={row} />,
          header: t("role"),
        },
        {
          accessorKey: "usersCount",
          cell: ({ row }) => {
            if (row.usersCount === 0) {
              return <span className="text-muted-foreground">0</span>;
            }

            return (
              <TooltipWithContent text={t("openUsersTooltip")}>
                <Link
                  className="text-primary inline-flex items-center gap-2"
                  data-page-transition="forward"
                  to={`/admin/core/users?roleId=${row.id}`}
                >
                  {row.usersCount}{" "}
                  <ArrowSquareOutIcon aria-hidden className="size-4" />
                </Link>
              </TooltipWithContent>
            );
          },
          header: t("usersCount"),
        },
        {
          accessorKey: "updatedAt",
          cell: ({ row }) => <DateFormat date={row.updatedAt} />,
          header: t("updatedAt"),
        },
        {
          align: "right",
          cell: ({ row }) => (
            <RoleRowActions
              aiAccessQuery={aiAccessQuery}
              onDelete={onDelete}
              onSave={onSave}
              onSaved={onSaved}
              role={row}
              searchRoles={searchRoles}
            />
          ),
          className: "w-20",
          header: "",
          id: "actions",
        },
      ]}
      customNoResults={{
        description: t("noResults.description"),
        icon: <ShieldIcon aria-hidden weight="duotone" />,
        title: t("noResults.title"),
      }}
      edges={data.edges}
      id="roles-table"
      order={{
        columns: ["updatedAt"],
        defaultOrder: ADMIN_ROLES_DEFAULT_ORDER,
      }}
      pageInfo={data.pageInfo}
      search
      searchPlaceholder={t("searchPlaceholder")}
    />
  );
};
