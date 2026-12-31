import {
  MagnifyingGlassMinusIcon,
  FloppyDiskIcon,
  HourglassIcon,
} from "@phosphor-icons/react/ssr";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useDebouncedCallback } from "use-debounce";
import { useFormatter, useLocale, useTranslations } from "use-intl";

import type { AdminRoleSearch } from "@/views/admin/views/core/users/roles/roles-query";

import { OptionsError } from "@/components/options-error";
import { RoleFormat } from "@/components/role-format";
import { resolveRoleName } from "@/components/role-name";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogClose, DialogFooter, useDialog } from "@/components/ui/dialog";
import { EmptyMessage } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";
import {
  adminErrorCodeOf,
  isAdminConfirmationCancelled,
} from "@/views/admin/views/core/shared/admin-mutation";

import type { InitialRoles, RoleDraft } from "./role-draft";
import type {
  UpdateAdminUserRoles,
  UserRoleRef,
  UserTemporaryRole,
} from "./user-roles-content";

import {
  initialRoleDraft,
  isRoleDraftChanged,
  temporaryPrimaryRoleOf,
  withPrimaryRole,
} from "./role-draft";
import {
  RemoveTemporaryRoleDialog,
  TemporaryPrimaryDialog,
} from "./temporary-role-dialogs";

/** A control's cell: the whole cell is the target, not just the dot. */
const CELL =
  "flex w-16 shrink-0 cursor-pointer items-center justify-center self-stretch sm:w-18";

const RoleRow = ({
  blockedPrimary,
  hideSecondary,
  isSecondary,
  name,
  note,
  onSecondaryChange,
  role,
}: {
  /** Why this role cannot be made primary. */
  blockedPrimary?: string;
  hideSecondary: boolean;
  isSecondary: boolean;
  name: string;
  /** When the role ends or starts, beside its name. */
  note?: React.ReactNode;
  onSecondaryChange: () => void;
  role: UserRoleRef;
}) => {
  const t = useTranslations("admin.role_automation.roles_dialog");
  const primaryCell = (
    <label className={cn(CELL, blockedPrimary && "cursor-not-allowed")}>
      <span className="sr-only">
        {t("primary_label", { role: name })}
        {blockedPrimary ? ` ${blockedPrimary}` : null}
      </span>
      <RadioGroupItem disabled={!!blockedPrimary} value={String(role.id)} />
    </label>
  );

  return (
    <li className="hover:bg-muted/50 flex min-h-11 shrink-0 items-center rounded-md text-sm transition-colors duration-150">
      <span className="flex min-w-0 flex-1 items-center gap-x-2 ps-3 max-sm:flex-col max-sm:items-start max-sm:py-1.5">
        <RoleFormat className="max-w-full truncate" role={role} />
        {note}
      </span>
      {blockedPrimary ? (
        <TooltipWithContent text={blockedPrimary}>
          {primaryCell}
        </TooltipWithContent>
      ) : (
        primaryCell
      )}
      <label
        className={cn(
          CELL,
          "transition-opacity duration-150",
          hideSecondary && "pointer-events-none opacity-0",
        )}
      >
        <span className="sr-only">{t("secondary_label", { role: name })}</span>
        <Checkbox
          checked={isSecondary}
          disabled={hideSecondary}
          onCheckedChange={onSecondaryChange}
        />
      </label>
    </li>
  );
};

/** Fades in, because it shows up in response to an answer. */
const RoleNote = ({ children }: { children: React.ReactNode }) => (
  <span className="text-muted-foreground ease-fluid inline-flex min-w-0 items-center gap-1 text-xs tabular-nums transition-opacity duration-200 starting:opacity-0">
    <HourglassIcon
      aria-hidden="true"
      className="size-3 shrink-0"
      weight="duotone"
    />
    <span className="truncate">{children}</span>
  </span>
);

/** The scrolling list under its Role, Primary and Secondary headings. */
const RoleList = ({
  children,
  isBusy,
  onPrimaryChange,
  primaryId,
}: {
  children: React.ReactNode;
  isBusy: boolean;
  onPrimaryChange: (value: unknown) => void;
  primaryId: number;
}) => {
  const t = useTranslations("admin.role_automation.roles_dialog");

  return (
    <RadioGroup
      aria-busy={isBusy}
      aria-label={t("primary")}
      className="-mx-3 flex h-72 w-auto flex-col gap-0 overflow-y-auto overscroll-contain sm:h-96"
      onValueChange={onPrimaryChange}
      value={String(primaryId)}
    >
      <div
        aria-hidden="true"
        className="bg-popover text-muted-foreground sticky top-0 z-10 flex shrink-0 items-center border-b py-2 text-xs font-medium"
      >
        <span className="flex-1 ps-3">{t("role")}</span>
        <span className="w-16 text-center sm:w-18">{t("primary")}</span>
        <span className="w-16 text-center sm:w-18">{t("secondary")}</span>
      </div>
      <ul className="flex flex-col pt-1">{children}</ul>
    </RadioGroup>
  );
};

/** The end date in short, with the year only when it isn't this one. */
const useFormatUntil = () => {
  const format = useFormatter();

  return (expiresAt: Date | null | string | undefined) => {
    if (!expiresAt) return null;
    const date = new Date(expiresAt);

    return format.dateTime(date, {
      day: "numeric",
      month: "short",
      year:
        date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    });
  };
};

/** The roles to list for a search: those the member holds first, then the rest. */
const useRoleRows = ({
  draft,
  initial,
  knownRoles,
  searchRoles,
}: {
  draft: RoleDraft;
  initial: InitialRoles;
  knownRoles: ReadonlyMap<number, UserRoleRef>;
  searchRoles: AdminRoleSearch;
}) => {
  const [query, setQuery] = React.useState("");
  const [search, setSearch] = React.useState("");
  const searchLater = useDebouncedCallback(setSearch, 300);
  const {
    data: options,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    gcTime: 0,
    placeholderData: keepPreviousData,
    queryFn: async () => await searchRoles(search),
    queryKey: ["vitnode", "admin", "user-role-options", search],
  });

  const needle = query.trim().toLowerCase();
  const initialIds = new Set([initial.primaryId, ...initial.secondaryIds]);
  const draftIds = new Set([draft.primaryId, ...draft.secondaryIds]);
  const isInitial = (role: UserRoleRef) => initialIds.has(role.id);
  const isOption = (role: UserRoleRef) =>
    options?.some(option => option.id === role.id) ?? false;
  // Roles held when the dialog opened stay on top, so a row never jumps away
  // from the pointer; ones picked from an earlier search follow.
  const held = [...knownRoles.values()].filter(
    role => isInitial(role) || draftIds.has(role.id),
  );
  const rows = options && [
    ...held.filter(
      role =>
        (isInitial(role) || !isOption(role)) &&
        role.name.some(({ name }) => name.toLowerCase().includes(needle)),
    ),
    ...options.filter(role => !isInitial(role)),
  ];

  return {
    hasFailed: isError && !options,
    isFetching,
    onRetry: () => void refetch(),
    onSearch: (value: string) => {
      setQuery(value);
      searchLater(value);
    },
    query,
    rows,
  };
};

const RowsSkeleton = () =>
  ["w-24", "w-32", "w-20", "w-28", "w-24"].map((width, index) => (
    <li
      aria-hidden="true"
      className="flex min-h-11 items-center px-3"
      key={`${width}-${String(index)}`}
    >
      <Skeleton className={cn("h-4", width)} />
    </li>
  ));

/**
 * Every role in one list with a Primary and a Secondary column; the roles the
 * member holds come first. Replacing a temporary primary role, or unchecking a
 * temporary secondary one, asks first.
 */
const UserRolesForm = ({
  id,
  onUpdateRoles,
  primaryRole,
  searchRoles,
  secondaryRoles,
  temporaryRoles,
}: {
  id: number;
  onUpdateRoles: UpdateAdminUserRoles;
  primaryRole: UserRoleRef;
  searchRoles: AdminRoleSearch;
  secondaryRoles: UserRoleRef[];
  temporaryRoles: UserTemporaryRole[];
}) => {
  const t = useTranslations("admin.role_automation.roles_dialog");
  const tShow = useTranslations("admin.user.show");
  const tError = useTranslations("core.global.errors");
  const tGlobal = useTranslations("core.global");
  const locale = useLocale();
  const formatUntil = useFormatUntil();
  const { setIsDirty, setOpen } = useDialog();
  const [isPending, startTransition] = React.useTransition();

  // Frozen while the dialog is open, so a refetch never moves the baseline.
  const [initial] = React.useState(() => ({
    primaryId: primaryRole.id,
    secondaryIds: secondaryRoles.map(role => role.id),
  }));
  const [draft, setDraft] = React.useState(() => initialRoleDraft(initial));
  const [knownRoles, setKnownRoles] = React.useState<Map<number, UserRoleRef>>(
    () =>
      new Map([primaryRole, ...secondaryRoles].map(role => [role.id, role])),
  );
  // The API's word for it, when the temporary roles never loaded here.
  const [isReportedTemporary, setIsReportedTemporary] = React.useState(false);
  const temporaryPrimary = temporaryRoles.find(
    ({ roleId, slot }) => slot === "primary" && roleId === initial.primaryId,
  );
  const hasTemporaryPrimary = !!temporaryPrimary || isReportedTemporary;
  const [asksAbout, setAsksAbout] = React.useState<null | number>(null);
  const [openRemoving, setRemoving] = React.useState<null | number>(null);
  const removing = useLastPresent(openRemoving);

  const untilOf = (roleId: number): null | string | undefined => {
    const temporary = temporaryRoles.find(role => role.roleId === roleId);
    if (temporary) return formatUntil(temporary.expiresAt);

    return roleId === initial.primaryId && isReportedTemporary
      ? null
      : undefined;
  };
  const nameOf = (roleId: number) => {
    const role = knownRoles.get(roleId);

    return role ? resolveRoleName(role, locale) : "";
  };
  const update = (next: RoleDraft) => {
    setDraft(next);
    setIsDirty?.(isRoleDraftChanged(next, initial));
  };
  const remember = (role: UserRoleRef) => {
    setKnownRoles(previous => new Map(previous).set(role.id, role));
  };
  const makePrimary = (roleId: number) => {
    if (
      hasTemporaryPrimary &&
      draft.primaryId === initial.primaryId &&
      roleId !== initial.primaryId
    ) {
      setAsksAbout(roleId);

      return;
    }
    update(withPrimaryRole(draft, initial, roleId));
  };
  const remove = (roleId: number) => {
    update({
      ...draft,
      secondaryIds: draft.secondaryIds.filter(item => item !== roleId),
    });
  };

  const secondaryIds = new Set(draft.secondaryIds);
  const replacesTemporary =
    hasTemporaryPrimary && draft.primaryId !== initial.primaryId;
  const waits = replacesTemporary && draft.waits === true;
  const { hasFailed, isFetching, onRetry, onSearch, query, rows } = useRoleRows(
    {
      draft,
      initial,
      knownRoles,
      searchRoles,
    },
  );

  const noteOf = (roleId: number): React.ReactNode => {
    if (waits && roleId === draft.primaryId) {
      return (
        <RoleNote key="after">
          {t("after", { role: nameOf(initial.primaryId) })}
        </RoleNote>
      );
    }
    const isHeld =
      roleId === draft.primaryId ||
      secondaryIds.has(roleId) ||
      (waits && roleId === initial.primaryId);
    const until = untilOf(roleId);
    if (!isHeld || until === undefined) return null;

    return (
      <RoleNote key="until">
        {until ? (
          <>
            <span className="sr-only">{t("temporary")} </span>
            {t("until", { date: until })}
          </>
        ) : (
          t("temporary")
        )}
      </RoleNote>
    );
  };

  const onSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    // The temporary roles arrived after the new primary role was picked.
    if (replacesTemporary && draft.waits === null) {
      setAsksAbout(draft.primaryId);

      return;
    }

    startTransition(async () => {
      const result = await onUpdateRoles(id, {
        roleId: draft.primaryId,
        secondaryRoleIds: draft.secondaryIds,
        temporaryPrimaryRole: replacesTemporary
          ? temporaryPrimaryRoleOf(draft, initial)
          : undefined,
      });

      if ("error" in result) {
        if (isAdminConfirmationCancelled(result.error)) return;

        if (adminErrorCodeOf(result.error.message) === "primary_grant_active") {
          setIsReportedTemporary(true);
          setAsksAbout(draft.primaryId);

          return;
        }
        toast.error(tError("title"), {
          description: tError("internal_server_error"),
        });

        return;
      }

      setIsDirty?.(false);
      setOpen?.(false);
      toast.success(tShow("rolesSaved"), {
        description: tShow("rolesSavedDesc"),
      });
    });
  };

  return (
    <>
      <form className="flex flex-col gap-3" onSubmit={onSubmit}>
        <Input
          aria-label={t("search")}
          onChange={event => {
            onSearch(event.target.value);
          }}
          placeholder={t("search")}
          type="search"
          value={query}
        />
        <RoleList
          isBusy={isFetching}
          onPrimaryChange={value => {
            const role = rows?.find(
              ({ id: roleId }) => String(roleId) === value,
            );
            if (!role) return;
            remember(role);
            makePrimary(role.id);
          }}
          primaryId={draft.primaryId}
        >
          {rows?.map(role => {
            const isSecondary = secondaryIds.has(role.id);
            const isTemporary = untilOf(role.id) !== undefined;

            return (
              <RoleRow
                blockedPrimary={
                  isSecondary && isTemporary && role.id !== initial.primaryId
                    ? t("make_primary_blocked")
                    : undefined
                }
                hideSecondary={
                  role.id === draft.primaryId ||
                  (waits && role.id === initial.primaryId)
                }
                isSecondary={isSecondary}
                key={role.id}
                name={resolveRoleName(role, locale)}
                note={noteOf(role.id)}
                onSecondaryChange={() => {
                  if (!isSecondary) {
                    remember(role);
                    update({
                      ...draft,
                      secondaryIds: [...draft.secondaryIds, role.id],
                    });
                  } else if (isTemporary) {
                    setRemoving(role.id);
                  } else {
                    remove(role.id);
                  }
                }}
                role={role}
              />
            );
          }) ??
            (hasFailed ? (
              <li>
                <OptionsError onRetry={onRetry} />
              </li>
            ) : (
              <RowsSkeleton />
            ))}
          {rows?.length === 0 ? (
            <li>
              <EmptyMessage
                illustration="search"
                role="status"
                icon={<MagnifyingGlassMinusIcon aria-hidden weight="duotone" />}
              >
                {t("no_results")}
              </EmptyMessage>
            </li>
          ) : null}
        </RoleList>

        <DialogFooter>
          <DialogClose
            render={<Button variant="ghost">{tGlobal("cancel")}</Button>}
          />
          <Button
            disabled={!isRoleDraftChanged(draft, initial)}
            isLoading={isPending}
            type="submit"
          >
            <FloppyDiskIcon aria-hidden="true" weight="duotone" />
            {tShow("saveRoles")}
          </Button>
        </DialogFooter>
      </form>

      <TemporaryPrimaryDialog
        next={asksAbout === null ? null : (knownRoles.get(asksAbout) ?? null)}
        onAnswer={answer => {
          if (asksAbout === null) return;
          update(withPrimaryRole(draft, initial, asksAbout, answer));
        }}
        onOpenChange={open => {
          if (!open) setAsksAbout(null);
        }}
        role={knownRoles.get(initial.primaryId) ?? primaryRole}
        until={formatUntil(temporaryPrimary?.expiresAt)}
      />
      <RemoveTemporaryRoleDialog
        onConfirm={() => {
          if (removing !== null) remove(removing);
        }}
        onOpenChange={open => {
          if (!open) setRemoving(null);
        }}
        open={openRemoving !== null}
        role={removing === null ? "" : nameOf(removing)}
        until={removing === null ? null : (untilOf(removing) ?? null)}
      />
    </>
  );
};

export default UserRolesForm;
