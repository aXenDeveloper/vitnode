import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  CheckIcon,
  ClockIcon,
  GitMergeIcon,
  HashIcon,
  LockSimpleIcon,
  PencilIcon,
  PlusIcon,
  StarIcon,
  TagIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useLocale, useNow, useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@/components/date-format";
import { roleOptionName } from "@/components/form/fields/roles";
import { ContentDataTable } from "@/components/table/content";
import { useDataTableUrl } from "@/components/table/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";
import { FormSheetContent } from "@/views/admin/views/core/shared/form-sheet-content";
import { IconAction } from "@/views/admin/views/core/shared/icon-action";

import type { AdminTag, AdminTagsPage, AdminTagStatusFilter } from "./tags-api";

import {
  approveAdminTag,
  rejectAdminTag,
  setAdminTagArchived,
} from "./tags-api";

const TagForm = React.lazy(async () => await import("./tag-form"));
const TagMergeDialogBody = React.lazy(
  async () => await import("./tag-merge-dialog"),
);

export type TagSheetState =
  | { mode: "create" }
  | { mode: "edit"; tag: AdminTag };

export interface TagsPermissions {
  canArchive: boolean;
  /** Approve and reject members' suggestions. */
  canCreate: boolean;
  canEdit: boolean;
  canMerge: boolean;
}

export const CreateTagButton = ({ onCreate }: { onCreate: () => void }) => {
  const t = useTranslations("admin.content.tags");

  return (
    <Button onClick={onCreate}>
      <PlusIcon aria-hidden />
      {t("create")}
    </Button>
  );
};

const StatusBadge = ({ tag }: { tag: AdminTag }) => {
  const t = useTranslations("admin.content.tags.status");
  if (tag.status === "active") {
    return <Badge variant="success">{t("active")}</Badge>;
  }
  if (tag.status === "archived") {
    return <Badge variant="secondary">{t("archived")}</Badge>;
  }
  if (tag.status === "pending") {
    return (
      <Badge variant="warning">
        <ClockIcon aria-hidden weight="duotone" />
        {t("pending")}
      </Badge>
    );
  }

  return <Badge variant="outline">{t("merged")}</Badge>;
};

/** Under the label: the slug and old links, who may add it, who suggested it. */
const TagDetails = ({ tag }: { tag: AdminTag }) => {
  const t = useTranslations("admin.content.tags");
  const locale = useLocale();
  const format = useFormatter();
  const suggestedAt = format.relativeTime(new Date(tag.createdAt), useNow());

  return (
    <span className="text-muted-foreground flex min-w-0 flex-col gap-0.5 text-xs">
      <span className="truncate font-mono">
        {tag.slug}
        {tag.aliases.length > 0
          ? ` · ${t("aliases", { aliases: tag.aliases.join(", ") })}`
          : ""}
      </span>
      {tag.roles ? (
        <span className="flex min-w-0 items-center gap-1">
          <LockSimpleIcon aria-hidden className="shrink-0" weight="duotone" />
          <span className="truncate">
            {tag.roles.length > 0
              ? t("roles_only", {
                  roles: tag.roles
                    .map(role => roleOptionName(role, locale))
                    .join(", "),
                })
              : t("roles_none")}
          </span>
        </span>
      ) : null}
      {tag.status === "pending" ? (
        <span className="truncate">
          {tag.suggestedBy
            ? t("suggested_by", {
                date: suggestedAt,
                name: tag.suggestedBy.name,
              })
            : t("suggested_by_deleted", { date: suggestedAt })}
        </span>
      ) : null}
    </span>
  );
};

const UsageCell = ({ tag }: { tag: AdminTag }) => {
  const t = useTranslations("admin.content.tags");
  if (tag.status === "pending") {
    return (
      <span className="tabular-nums">
        {t("records_waiting", { count: tag.usage })}
      </span>
    );
  }
  if (tag.status !== "merged") {
    return (
      <span className="tabular-nums">{t("records", { count: tag.usage })}</span>
    );
  }

  return (
    <span className="flex flex-col gap-0.5 text-sm">
      {tag.mergedInto ? (
        <span>{t("merged_into", { label: tag.mergedInto.label })}</span>
      ) : null}
      <span className="text-muted-foreground tabular-nums">
        {tag.pendingMerge > 0
          ? t("merge_pending", { count: tag.pendingMerge })
          : t("merge_done")}
      </span>
    </span>
  );
};

const CONFIRMED_ACTIONS = {
  archive: {
    icon: <ArchiveIcon aria-hidden weight="duotone" />,
    run: async (id: number) => await setAdminTagArchived(id, true),
  },
  reject: {
    icon: <XCircleIcon aria-hidden weight="duotone" />,
    run: rejectAdminTag,
  },
};

interface ConfirmingTag {
  action: keyof typeof CONFIRMED_ACTIONS;
  tag: AdminTag;
}

const ConfirmTagDialog = ({
  confirming,
  onClose,
  onDone,
}: {
  confirming: ConfirmingTag | null;
  onClose: () => void;
  onDone: () => Promise<void>;
}) => {
  const { action, tag } = useLastPresent(confirming) ?? {
    action: "archive",
    tag: null,
  };
  const t = useTranslations(`admin.content.tags.${action}`);

  return (
    <ConfirmActionAlertDialog
      description={t("desc", { count: tag?.usage ?? 0 })}
      icon={CONFIRMED_ACTIONS[action].icon}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      onSubmit={async () => {
        if (!tag) return;
        const result = await CONFIRMED_ACTIONS[action].run(tag.id);
        if ("error" in result) {
          toast.error(t("error"), { description: t("error_desc") });

          return;
        }
        toast.success(t("success"), {
          description: t("success_desc", { label: tag.label }),
        });
        await onDone();
        onClose();
      }}
      open={confirming !== null}
      textSubmit={t("confirm")}
      title={t("title", { label: tag?.label ?? "" })}
    />
  );
};

/** Says how many suggestions wait, with a way to them, on every other filter. */
export const PendingTagsAlert = ({
  count,
  onReview,
}: {
  count: number;
  onReview: () => void;
}) => {
  const t = useTranslations("admin.content.tags.pending_alert");

  return (
    <Alert icon={<ClockIcon aria-hidden weight="duotone" />} variant="info">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <AlertTitle>{t("title", { count })}</AlertTitle>
          <AlertDescription>{t("desc")}</AlertDescription>
        </div>
        <Button onClick={onReview} size="sm" variant="outline">
          <TagIcon aria-hidden weight="duotone" />
          {t("review")}
        </Button>
      </div>
    </Alert>
  );
};

/**
 * AdminCP -> Content -> Tags: the vocabulary as a searchable, paged table
 * with status, usage, aliases, recommended and restricted tags, members'
 * suggestions waiting for review, and the actions each permission allows.
 */
export const TagsContent = ({
  adminUserId,
  data,
  onOpenSheet,
  onRefresh,
  onSheetOpenChange,
  permissions,
  sheet,
  sheetOpen,
  status,
}: {
  adminUserId: AdminIdentity;
  data: AdminTagsPage;
  onOpenSheet: (state: TagSheetState) => void;
  onRefresh: () => Promise<void>;
  onSheetOpenChange: (open: boolean) => void;
  permissions: TagsPermissions;
  sheet: TagSheetState;
  sheetOpen: boolean;
  status: AdminTagStatusFilter;
}) => {
  const t = useTranslations("admin.content.tags");
  const [confirming, setConfirming] = React.useState<ConfirmingTag | null>(
    null,
  );
  const [approving, setApproving] = React.useState<null | number>(null);
  const [restoring, setRestoring] = React.useState<null | number>(null);
  const [merging, setMerging] = React.useState<AdminTag | null>(null);
  const mergeSource = useLastPresent(merging);
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const isSearching = Boolean(useDataTableUrl().searchParams.get("search"));
  const emptyTexts =
    isSearching || (status !== "active" && status !== "pending")
      ? { description: t("empty.filtered"), title: t("empty.filtered_title") }
      : status === "pending"
        ? { description: t("empty.pending"), title: t("empty.pending_title") }
        : { description: t("empty.desc"), title: t("empty.title") };

  const restore = async (tag: AdminTag) => {
    setRestoring(tag.id);
    const result = await setAdminTagArchived(tag.id, false);
    if ("error" in result) {
      setRestoring(null);
      toast.error(t("restore.error"), { description: t("restore.error_desc") });

      return;
    }
    toast.success(t("restore.success"), {
      description: t("restore.success_desc", { label: tag.label }),
    });
    await onRefresh();
    setRestoring(null);
  };

  const approve = async (tag: AdminTag) => {
    setApproving(tag.id);
    const result = await approveAdminTag(tag.id);
    if ("error" in result) {
      setApproving(null);
      toast.error(t("approve.error"), { description: t("approve.error_desc") });

      return;
    }
    toast.success(t("approve.success"), {
      description: t("approve.success_desc", { label: tag.label }),
    });
    await onRefresh();
    setApproving(null);
  };

  return (
    <>
      <ContentDataTable<AdminTag>
        columns={[
          {
            accessorKey: "label",
            cell: ({ row }) => (
              <span className="flex min-w-0 flex-col gap-0.5 whitespace-normal">
                <span className="flex min-w-0 items-center gap-1.5 font-medium">
                  <HashIcon
                    aria-hidden="true"
                    className="text-muted-foreground size-4 shrink-0"
                    weight="duotone"
                  />
                  <span className="truncate">{row.label}</span>
                  {row.recommended ? (
                    <TooltipWithContent text={t("recommended")}>
                      <StarIcon
                        aria-label={t("recommended")}
                        className="text-muted-foreground size-4 shrink-0"
                        role="img"
                        weight="duotone"
                      />
                    </TooltipWithContent>
                  ) : null}
                </span>
                <TagDetails tag={row} />
              </span>
            ),
            className: "min-w-56",
            header: t("columns.tag"),
          },
          {
            accessorKey: "status",
            cell: ({ row }) => <StatusBadge tag={row} />,
            className: "w-28",
            header: t("columns.status"),
          },
          {
            accessorKey: "usage",
            cell: ({ row }) => <UsageCell tag={row} />,
            className: "w-48",
            header: t("columns.usage"),
          },
          {
            accessorKey: "updatedAt",
            cell: ({ row }) => <DateFormat date={row.updatedAt} />,
            className: "text-muted-foreground w-36",
            header: t("columns.updated_at"),
          },
          {
            align: "right",
            cell: ({ row }) => (
              <div
                aria-label={t("actions.label", { label: row.label })}
                className="flex justify-end gap-1"
                role="group"
              >
                {permissions.canCreate && row.status === "pending" ? (
                  <IconAction
                    aria-label={`${t("actions.approve")}: ${row.label}`}
                    disabled={approving !== null}
                    isLoading={approving === row.id}
                    onClick={() => void approve(row)}
                    tooltip={t("actions.approve")}
                    variant="default"
                  >
                    <CheckIcon aria-hidden />
                  </IconAction>
                ) : null}
                {permissions.canEdit && row.status !== "merged" ? (
                  <IconAction
                    aria-label={`${t("actions.edit")}: ${row.label}`}
                    onClick={() => onOpenSheet({ mode: "edit", tag: row })}
                    tooltip={t("actions.edit")}
                  >
                    <PencilIcon aria-hidden weight="duotone" />
                  </IconAction>
                ) : null}
                {permissions.canMerge && row.status !== "merged" ? (
                  <IconAction
                    aria-label={`${t("actions.merge")}: ${row.label}`}
                    onClick={() => setMerging(row)}
                    tooltip={t("actions.merge")}
                  >
                    <GitMergeIcon aria-hidden weight="duotone" />
                  </IconAction>
                ) : null}
                {permissions.canArchive && row.status === "active" ? (
                  <IconAction
                    aria-label={`${t("actions.archive")}: ${row.label}`}
                    onClick={() =>
                      setConfirming({ action: "archive", tag: row })
                    }
                    tooltip={t("actions.archive")}
                  >
                    <ArchiveIcon aria-hidden weight="duotone" />
                  </IconAction>
                ) : null}
                {permissions.canCreate && row.status === "pending" ? (
                  <IconAction
                    aria-label={`${t("actions.reject")}: ${row.label}`}
                    onClick={() =>
                      setConfirming({ action: "reject", tag: row })
                    }
                    tooltip={t("actions.reject")}
                    variant="destructive"
                  >
                    <XCircleIcon aria-hidden weight="duotone" />
                  </IconAction>
                ) : null}
                {permissions.canArchive && row.status === "archived" ? (
                  <IconAction
                    aria-label={`${t("actions.restore")}: ${row.label}`}
                    disabled={restoring !== null}
                    isLoading={restoring === row.id}
                    onClick={() => void restore(row)}
                    tooltip={t("actions.restore")}
                  >
                    <ArrowCounterClockwiseIcon aria-hidden />
                  </IconAction>
                ) : null}
              </div>
            ),
            className: "w-44",
            header: "",
            id: "actions",
          },
        ]}
        customNoResults={{
          illustration: "tags",
          icon: <TagIcon aria-hidden weight="duotone" />,
          ...emptyTexts,
        }}
        edges={data.tags}
        filters={[
          {
            defaultValues: ["active"],
            id: "status",
            label: t("filters.status"),
            options: [
              { label: t("status.active"), value: "active" },
              { label: t("status.pending"), value: "pending" },
              { label: t("status.archived"), value: "archived" },
              { label: t("status.merged"), value: "merged" },
            ],
            single: { allLabel: t("status.all") },
          },
        ]}
        id="tags-table"
        order={{ defaultOrder: { column: "label", order: "asc" } }}
        pageInfo={{
          count: data.tags.length,
          currentPage: data.page,
          endCursor: null,
          hasNextPage: data.page < totalPages,
          hasPreviousPage: data.page > 1,
          pageSize: data.pageSize,
          startCursor: null,
          totalCount: data.total,
          totalPages,
        }}
        search
        searchPlaceholder={t("search")}
      />

      <Sheet onOpenChange={onSheetOpenChange} open={sheetOpen}>
        <FormSheetContent
          description={t("form.sheet_desc")}
          title={
            sheet.mode === "edit"
              ? t("form.edit_title")
              : t("form.create_title")
          }
        >
          <TagForm
            key={sheet.mode === "edit" ? sheet.tag.id : "new"}
            onSaved={async () => {
              await onRefresh();
              onSheetOpenChange(false);
            }}
            tag={sheet.mode === "edit" ? sheet.tag : undefined}
          />
        </FormSheetContent>
      </Sheet>

      <Dialog
        onOpenChange={open => {
          if (!open) setMerging(null);
        }}
        open={merging !== null}
      >
        <DialogContent className="sm:max-w-xl">
          <React.Suspense fallback={<Skeleton className="h-96 rounded-lg" />}>
            {mergeSource ? (
              <TagMergeDialogBody
                adminUserId={adminUserId}
                key={mergeSource.id}
                onMerged={async () => {
                  await onRefresh();
                  setMerging(null);
                }}
                source={mergeSource}
              />
            ) : null}
          </React.Suspense>
        </DialogContent>
      </Dialog>

      <ConfirmTagDialog
        confirming={confirming}
        onClose={() => setConfirming(null)}
        onDone={onRefresh}
      />
    </>
  );
};
