import {
  DotsThreeOutlineIcon,
  PencilIcon,
  TrashIcon,
  UserIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import type { ColumnDef } from "@/components/table/data-table-content";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { TooltipWithContent } from "@/components/ui/tooltip";

import type { AdminWordFilter } from "./word-filter-api";

import { ACTION_ICON, ACTION_TONE } from "./word-filter-action";

/** On/off in the row: flips at once, settles when the list refreshes. */
const EnabledSwitch = ({
  disabled,
  filter,
  onToggle,
}: {
  disabled: boolean;
  filter: AdminWordFilter;
  onToggle: (filter: AdminWordFilter, enabled: boolean) => Promise<boolean>;
}) => {
  const t = useTranslations("admin.moderation.word_filter");
  const [pending, setPending] = React.useState<boolean | null>(null);
  const [seen, setSeen] = React.useState(filter.enabled);
  if (seen !== filter.enabled) {
    setSeen(filter.enabled);
    setPending(null);
  }

  return (
    <Switch
      aria-label={t("actions.enabled_label", { pattern: filter.pattern })}
      checked={pending ?? filter.enabled}
      disabled={disabled}
      onCheckedChange={async enabled => {
        setPending(enabled);
        if (!(await onToggle(filter, enabled))) setPending(null);
      }}
    />
  );
};

/** The pattern and what replaces it; opens the editor for those who can manage. */
const PatternCell = ({
  canManage,
  filter,
  onEdit,
}: {
  canManage: boolean;
  filter: AdminWordFilter;
  onEdit: (filter: AdminWordFilter) => void;
}) => {
  const t = useTranslations("admin.moderation.word_filter");
  const content = (
    <span className="flex min-w-0 flex-col gap-0.5 whitespace-normal">
      <span className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            "font-mono text-sm break-all underline-offset-4",
            canManage && "group-hover/pattern:underline",
            filter.enabled
              ? "text-foreground"
              : "text-muted-foreground line-through decoration-1",
          )}
        >
          {filter.pattern}
        </span>
        {filter.applyToProfiles ? (
          <TooltipWithContent text={t("profiles")}>
            <UserIcon
              aria-label={t("profiles")}
              className="text-muted-foreground size-3.5 shrink-0"
              role="img"
              weight="duotone"
            />
          </TooltipWithContent>
        ) : null}
      </span>
      {filter.action === "replace" ? (
        <span className="text-muted-foreground font-mono text-xs break-all">
          → {filter.replacement ?? t("mask_default")}
        </span>
      ) : null}
    </span>
  );

  return canManage ? (
    <button
      aria-label={`${t("actions.edit")}: ${filter.pattern}`}
      className="group/pattern focus-visible:ring-ring/50 rounded-sm text-start outline-none focus-visible:ring-3"
      onClick={() => {
        onEdit(filter);
      }}
      type="button"
    >
      {content}
    </button>
  ) : (
    content
  );
};

const RowMenu = ({
  filter,
  onDelete,
  onEdit,
}: {
  filter: AdminWordFilter;
  onDelete: (filter: AdminWordFilter) => void;
  onEdit: (filter: AdminWordFilter) => void;
}) => {
  const t = useTranslations("admin.moderation.word_filter.actions");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={t("label", { pattern: filter.pattern })}
            size="icon"
            variant="ghost"
          />
        }
      >
        <DotsThreeOutlineIcon aria-hidden="true" weight="duotone" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => {
            onEdit(filter);
          }}
        >
          <PencilIcon aria-hidden="true" weight="duotone" />
          {t("edit")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            onDelete(filter);
          }}
          variant="destructive"
        >
          <TrashIcon aria-hidden="true" weight="duotone" />
          {t("delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** The Word filter table's columns; the row menu needs the manage permission. */
export const useWordFilterColumns = ({
  canManage,
  onDelete,
  onEdit,
  onToggle,
}: {
  canManage: boolean;
  onDelete: (filter: AdminWordFilter) => void;
  onEdit: (filter: AdminWordFilter) => void;
  onToggle: (filter: AdminWordFilter, enabled: boolean) => Promise<boolean>;
}): ColumnDef<AdminWordFilter>[] => {
  const t = useTranslations("admin.moderation.word_filter");

  return [
    {
      accessorKey: "pattern",
      header: t("columns.pattern"),
      className: "min-w-48",
      cell: ({ row }) => (
        <PatternCell canManage={canManage} filter={row} onEdit={onEdit} />
      ),
    },
    {
      accessorKey: "action",
      header: t("columns.action"),
      className: "w-48",
      cell: ({ row }) => {
        const Icon = ACTION_ICON[row.action];

        return (
          <Badge variant={row.enabled ? ACTION_TONE[row.action] : "outline"}>
            <Icon
              aria-hidden="true"
              data-icon="inline-start"
              weight="duotone"
            />
            {t(`action.${row.action}`)}
          </Badge>
        );
      },
    },
    {
      accessorKey: "match",
      header: t("columns.match"),
      className: "w-36",
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {t(`match.${row.match}`)}
        </span>
      ),
    },
    {
      accessorKey: "hits",
      align: "right",
      header: t("columns.hits"),
      className: "w-24",
      cell: ({ row }) => (
        <span className="text-sm tabular-nums">{row.hits}</span>
      ),
    },
    {
      accessorKey: "enabled",
      align: "center",
      header: t("columns.enabled"),
      className: "w-16",
      cell: ({ row }) => (
        <EnabledSwitch disabled={!canManage} filter={row} onToggle={onToggle} />
      ),
    },
    ...(canManage
      ? [
          {
            id: "actions",
            align: "right",
            header: "",
            className: "w-14",
            cell: ({ row }) => (
              <RowMenu filter={row} onDelete={onDelete} onEdit={onEdit} />
            ),
          } satisfies ColumnDef<AdminWordFilter>,
        ]
      : []),
  ];
};
