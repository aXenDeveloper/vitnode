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
import { useFormatter, useLocale, useTranslations } from "use-intl";

import type { AdminIdentity } from "@/views/admin/views/core/shared/admin-scope";

import { ConfirmActionAlertDialog } from "@/components/confirm-action/confirm-action-alert-dialog";
import { roleOptionName } from "@/components/form/fields/roles";
import { ContentDataTable } from "@/components/table/content";
import { useDataTableUrl } from "@/components/table/navigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { useLastPresent } from "@/hooks/use-last-present";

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
  const suggestedAt = format.relativeTime(new Date(tag.createdAt));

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

const ArchiveTagDialog = ({
  onClose,
  onDone,
  tag: openTag,
}: {
  onClose: () => void;
  onDone: () => Promise<void>;
  tag: AdminTag | null;
}) => {
  const t = useTranslations("admin.content.tags.archive");
  const tag = useLastPresent(openTag);

  return (
    <ConfirmActionAlertDialog
      description={t("desc")}
      icon={<ArchiveIcon aria-hidden weight="duotone" />}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      onSubmit={async () => {
        if (!tag) return;
        const result = await setAdminTagArchived(tag.id, true);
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
      open={openTag !== null}
      textSubmit={t("confirm")}
      title={t("title", { label: tag?.label ?? "" })}
    />
  );
};

const RejectTagDialog = ({
  onClose,
  onDone,
  tag: openTag,
}: {
  onClose: () => void;
  onDone: () => Promise<void>;
  tag: AdminTag | null;
}) => {
  const t = useTranslations("admin.content.tags.reject");
  const tag = useLastPresent(openTag);

  return (
    <ConfirmActionAlertDialog
      description={t("desc", { count: tag?.usage ?? 0 })}
      icon={<XCircleIcon aria-hidden weight="duotone" />}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      onSubmit={async () => {
        if (!tag) return;
        const result = await rejectAdminTag(tag.id);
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
      open={openTag !== null}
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
  const [archiving, setArchiving] = React.useState<AdminTag | null>(null);
  const [rejecting, setRejecting] = React.useState<AdminTag | null>(null);
  const [approving, setApproving] = React.useState<null | number>(null);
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
    const result = await setAdminTagArchived(tag.id, false);
    if ("error" in result) {
      toast.error(t("restore.error"), { description: t("restore.error_desc") });

      return;
    }
    toast.success(t("restore.success"), {
      description: t("restore.success_desc", { label: tag.label }),
    });
    await onRefresh();
  };

  const approve = async (tag: AdminTag) => {
    setApproving(tag.id);
    const result = await approveAdminTag(tag.id);
    setApproving(null);
    if ("error" in result) {
      toast.error(t("approve.error"), { description: t("approve.error_desc") });

      return;
    }
    toast.success(t("approve.success"), {
      description: t("approve.success_desc", { label: tag.label }),
    });
    await onRefresh();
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
            align: "right",
            cell: ({ row }) => (
              <div
                aria-label={t("actions.label", { label: row.label })}
                className="flex justify-end gap-1"
                role="group"
              >
                {permissions.canCreate && row.status === "pending" ? (
                  <TooltipWithContent text={t("actions.approve")}>
                    <Button
                      aria-label={`${t("actions.approve")}: ${row.label}`}
                      disabled={approving !== null}
                      isLoading={approving === row.id}
                      onClick={() => void approve(row)}
                      size="icon"
                    >
                      <CheckIcon aria-hidden />
                    </Button>
                  </TooltipWithContent>
                ) : null}
                {permissions.canEdit && row.status !== "merged" ? (
                  <TooltipWithContent text={t("actions.edit")}>
                    <Button
                      aria-label={`${t("actions.edit")}: ${row.label}`}
                      onClick={() => onOpenSheet({ mode: "edit", tag: row })}
                      size="icon"
                      variant="ghost"
                    >
                      <PencilIcon aria-hidden weight="duotone" />
                    </Button>
                  </TooltipWithContent>
                ) : null}
                {permissions.canMerge && row.status !== "merged" ? (
                  <TooltipWithContent text={t("actions.merge")}>
                    <Button
                      aria-label={`${t("actions.merge")}: ${row.label}`}
                      onClick={() => setMerging(row)}
                      size="icon"
                      variant="ghost"
                    >
                      <GitMergeIcon aria-hidden weight="duotone" />
                    </Button>
                  </TooltipWithContent>
                ) : null}
                {permissions.canArchive && row.status === "active" ? (
                  <TooltipWithContent text={t("actions.archive")}>
                    <Button
                      aria-label={`${t("actions.archive")}: ${row.label}`}
                      onClick={() => setArchiving(row)}
                      size="icon"
                      variant="ghost"
                    >
                      <ArchiveIcon aria-hidden weight="duotone" />
                    </Button>
                  </TooltipWithContent>
                ) : null}
                {permissions.canCreate && row.status === "pending" ? (
                  <TooltipWithContent text={t("actions.reject")}>
                    <Button
                      aria-label={`${t("actions.reject")}: ${row.label}`}
                      onClick={() => setRejecting(row)}
                      size="icon"
                      variant="destructive"
                    >
                      <XCircleIcon aria-hidden weight="duotone" />
                    </Button>
                  </TooltipWithContent>
                ) : null}
                {permissions.canArchive && row.status === "archived" ? (
                  <TooltipWithContent text={t("actions.restore")}>
                    <Button
                      aria-label={`${t("actions.restore")}: ${row.label}`}
                      onClick={() => void restore(row)}
                      size="icon"
                      variant="ghost"
                    >
                      <ArrowCounterClockwiseIcon aria-hidden />
                    </Button>
                  </TooltipWithContent>
                ) : null}
              </div>
            ),
            className: "w-44",
            header: "",
            id: "actions",
          },
        ]}
        customNoResults={{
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
            fallback={
              <div className="flex flex-1 items-center justify-center">
                <Spinner size="xl" />
              </div>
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
          </React.Suspense>
        </SheetContent>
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

      <ArchiveTagDialog
        onClose={() => setArchiving(null)}
        onDone={onRefresh}
        tag={archiving}
      />

      <RejectTagDialog
        onClose={() => setRejecting(null)}
        onDone={onRefresh}
        tag={rejecting}
      />
    </>
  );
};
