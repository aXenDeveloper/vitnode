import {
  BookmarkSimpleIcon,
  GitMergeIcon,
  LockSimpleIcon,
  PencilIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { DateFormat } from "@vitnode/core/components/date-format";
import { roleOptionName } from "@vitnode/core/components/form/fields/roles";
import { ContentDataTable } from "@vitnode/core/components/table/content";
import { ActionSwapText } from "@vitnode/core/components/ui/action-swap";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { useLastPresent } from "@vitnode/core/hooks/use-last-present";
import { localizeHref } from "@vitnode/core/tanstack/i18n";
import { IconAction } from "@vitnode/core/views/admin/views/core/shared/icon-action";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import { prefixName } from "@/content/prefix";

import type { AdminPrefix, PrefixForum, PrefixPage } from "./prefixes-api";

import { forumHref } from "../forum-links";
import { forumOptions } from "../forum-options";
import { ForumIcon } from "../forum-ui";
import { PrefixBadge } from "../topic-prefix";
import { deletePrefix } from "./prefixes-api";

const SHOWN_FORUMS = 2;

export interface PrefixPermissions {
  canDelete: boolean;
  canEdit: boolean;
  canMerge: boolean;
}

/** The badge, and who may choose it when not everyone. */
const PrefixCell = ({ prefix }: { prefix: AdminPrefix }) => {
  const t = useTranslations("@vitnode/forum.admin.prefixes");
  const locale = useLocale();

  return (
    <span className="flex min-w-0 flex-col items-start gap-1 whitespace-normal">
      <PrefixBadge prefix={prefix} />
      {prefix.roles ? (
        <span className="text-muted-foreground flex min-w-0 items-center gap-1 text-xs">
          <LockSimpleIcon aria-hidden className="shrink-0" weight="duotone" />
          {prefix.roles.length > 0
            ? t("roles_only", {
                roles: prefix.roles
                  .map(role => roleOptionName(role, locale))
                  .join(", "),
              })
            : t("roles_none")}
        </span>
      ) : null}
    </span>
  );
};

type ForumPaths = ReadonlyMap<number, string>;

/** The names from the top forum down, for each forum inside another. */
const subforumPaths = (forums: readonly PrefixForum[]): ForumPaths => {
  const byId = new Map(forums.map(forum => [forum.id, forum]));
  const above = ({ name, parentId }: PrefixForum): string[] => {
    const parent = parentId === null ? undefined : byId.get(parentId);

    return parent ? [...above(parent), name] : [name];
  };

  return new Map(
    forums.flatMap(forum =>
      forum.parentId === null ? [] : [[forum.id, above(forum).join(" › ")]],
    ),
  );
};

const ForumLinks = ({
  forums,
  paths,
}: {
  forums: AdminPrefix["forums"];
  paths: ForumPaths;
}) => {
  const locale = useLocale();

  return forums.map(({ color, icon, id, name, slug }) => {
    const path = paths.get(id);
    const link = (
      // A new tab: leaving the last AdminCP tab ends its session.
      <a
        className="inline-flex min-w-0 items-center gap-1.5 underline-offset-4 hover:underline"
        href={localizeHref(forumHref(slug), locale)}
        key={id}
        rel="noopener noreferrer"
        target="_blank"
      >
        <ForumIcon
          className="size-6 rounded-md *:size-4 *:text-sm"
          color={color}
          icon={icon}
        />
        <span className="min-w-0 wrap-anywhere">{name}</span>
      </a>
    );

    return path ? (
      <TooltipWithContent key={id} text={path}>
        {link}
      </TooltipWithContent>
    ) : (
      link
    );
  });
};

/** The forums that offer the prefix, each a link to its public page. */
const ForumsCell = ({
  forums,
  paths,
}: {
  forums: AdminPrefix["forums"];
  paths: ForumPaths;
}) => {
  const t = useTranslations("@vitnode/forum.admin.prefixes");
  const moreId = React.useId();
  const [isExpanded, setIsExpanded] = React.useState(false);
  if (forums.length === 0) {
    return <span className="text-muted-foreground">{t("no_forums")}</span>;
  }
  const more = forums.slice(SHOWN_FORUMS);

  return (
    <div className="whitespace-normal">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <ForumLinks forums={forums.slice(0, SHOWN_FORUMS)} paths={paths} />
        {more.length > 0 ? (
          <button
            aria-controls={moreId}
            aria-expanded={isExpanded}
            className="text-muted-foreground hover:text-foreground cursor-pointer underline-offset-4 hover:underline"
            onClick={() => setIsExpanded(!isExpanded)}
            type="button"
          >
            <ActionSwapText value={isExpanded ? "less" : "more"}>
              {isExpanded
                ? t("fewer_forums")
                : t("more_forums", { count: more.length })}
            </ActionSwapText>
          </button>
        ) : null}
      </div>
      {more.length > 0 ? (
        // Its width is left out of the column's, so opening it moves no column.
        <div
          className={cn(
            "grid transition-[grid-template-rows,opacity] contain-inline-size motion-reduce:transition-opacity",
            isExpanded
              ? "ease-fluid grid-rows-[1fr] opacity-100 duration-250"
              : "grid-rows-[0fr] opacity-0 duration-180 ease-in-out",
          )}
          id={moreId}
          inert={!isExpanded}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1.5">
              <ForumLinks forums={more} paths={paths} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

const DeletePrefixDialog = ({
  onClose,
  onDone,
  prefix,
}: {
  onClose: () => void;
  onDone: () => Promise<void>;
  prefix: AdminPrefix | null;
}) => {
  const shown = useLastPresent(prefix);
  const t = useTranslations("@vitnode/forum.admin.prefixes.delete");
  const locale = useLocale();
  const name = shown ? prefixName(shown, locale) : "";

  return (
    <ConfirmActionAlertDialog
      description={t("desc", { count: shown?.topics ?? 0 })}
      icon={<TrashIcon aria-hidden weight="duotone" />}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      onSubmit={async () => {
        if (!shown) return;
        const result = await deletePrefix(shown.id);
        if ("error" in result) {
          if (!result.error.cancelled) {
            toast.error(t("error"), { description: t("error_desc") });
          }

          return;
        }
        toast.success(t("success"), {
          description: t("success_desc", { name }),
        });
        await onDone();
        onClose();
      }}
      open={prefix !== null}
      textSubmit={t("confirm")}
      title={t("title", { name })}
    />
  );
};

/** The library as a searchable, sortable, paged table. */
export const PrefixesTable = ({
  data,
  forums,
  isFiltered,
  onEdit,
  onMerge,
  onRefresh,
  permissions,
}: {
  data: PrefixPage;
  forums: PrefixForum[];
  /** Nothing found then means the filters, not an empty library. */
  isFiltered: boolean;
  onEdit: (prefix: AdminPrefix) => void;
  onMerge: (prefix: AdminPrefix) => void;
  onRefresh: () => Promise<void>;
  permissions: PrefixPermissions;
}) => {
  const t = useTranslations("@vitnode/forum.admin.prefixes");
  const paths = React.useMemo(() => subforumPaths(forums), [forums]);
  const locale = useLocale();
  const [deleting, setDeleting] = React.useState<AdminPrefix | null>(null);
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <>
      <ContentDataTable<AdminPrefix>
        columns={[
          {
            accessorKey: "name",
            cell: ({ row }) => <PrefixCell prefix={row} />,
            className: "min-w-44",
            header: t("columns.prefix"),
          },
          {
            cell: ({ row }) => <ForumsCell forums={row.forums} paths={paths} />,
            className: "min-w-44",
            header: t("columns.forums"),
            id: "forums",
          },
          {
            accessorKey: "topics",
            cell: ({ row }) => (
              <span className="tabular-nums">
                {t("topics", { count: row.topics })}
              </span>
            ),
            className: "w-32",
            header: t("columns.topics"),
          },
          {
            accessorKey: "updatedAt",
            cell: ({ row }) => <DateFormat date={row.updatedAt} />,
            className: "text-muted-foreground w-36",
            header: t("columns.updated_at"),
          },
          {
            align: "right",
            cell: ({ row }) => {
              const name = prefixName(row, locale);

              return (
                <div
                  aria-label={t("actions.label", { name })}
                  className="flex justify-end gap-1"
                  role="group"
                >
                  {permissions.canEdit ? (
                    <IconAction
                      aria-label={`${t("actions.edit")}: ${name}`}
                      onClick={() => onEdit(row)}
                      tooltip={t("actions.edit")}
                    >
                      <PencilIcon aria-hidden weight="duotone" />
                    </IconAction>
                  ) : null}
                  {permissions.canMerge ? (
                    <IconAction
                      aria-label={`${t("actions.merge")}: ${name}`}
                      onClick={() => onMerge(row)}
                      tooltip={t("actions.merge")}
                    >
                      <GitMergeIcon aria-hidden weight="duotone" />
                    </IconAction>
                  ) : null}
                  {permissions.canDelete ? (
                    <IconAction
                      aria-label={`${t("actions.delete")}: ${name}`}
                      onClick={() => setDeleting(row)}
                      tooltip={t("actions.delete")}
                      variant="destructive"
                    >
                      <TrashIcon aria-hidden weight="duotone" />
                    </IconAction>
                  ) : null}
                </div>
              );
            },
            className: "w-36",
            header: "",
            id: "actions",
          },
        ]}
        customNoResults={{
          description: t(isFiltered ? "empty.filtered" : "empty.desc"),
          icon: <BookmarkSimpleIcon aria-hidden weight="duotone" />,
          illustration: "tags",
          title: t(isFiltered ? "empty.filtered_title" : "empty.title"),
        }}
        edges={data.prefixes}
        filters={[
          {
            id: "forum",
            label: t("filters.forum"),
            tree: forumOptions(
              // A forum that only links elsewhere offers no prefixes.
              forums.map(forum => ({ ...forum, disabled: forum.isLink })),
            ),
          },
        ]}
        id="forum-prefixes-table"
        order={{
          columns: ["name", "topics", "updatedAt"],
          defaultOrder: { column: "updatedAt", order: "desc" },
        }}
        pageInfo={{
          count: data.prefixes.length,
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
      <DeletePrefixDialog
        onClose={() => setDeleting(null)}
        onDone={onRefresh}
        prefix={deleting}
      />
    </>
  );
};
