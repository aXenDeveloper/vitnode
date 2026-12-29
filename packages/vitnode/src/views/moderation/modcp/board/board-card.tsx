import { useDraggable } from "@dnd-kit/core";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckCircleIcon,
  CircleNotchIcon,
  ClockIcon,
  DotsSixVerticalIcon,
  DotsThreeIcon,
  StackIcon,
  UserIcon,
  WarningIcon,
} from "@phosphor-icons/react/ssr";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { DateFormat } from "@/components/date-format";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FEEDBACK_TONE_TEXT } from "@/components/ui/feedback-tone";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { TooltipWithContent } from "@/components/ui/tooltip";
import { ReportReasonLabel } from "@/views/moderation/report-reason-label";

import type { ModcpBoardReport, ModcpBoardStatus } from "../modcp-query";

import { MODCP_BOARD_STATUSES } from "../modcp-query";
import { PersonAvatar, StatusLozenge } from "../report-tone";
import { useTargetLabel } from "../status-badge";

export const BOARD_CARD_CLASS =
  "bg-card text-card-foreground ring-border @container/report-card relative min-w-0 rounded-lg p-3 shadow-xs ring-1";

export const BoardStatusIcon = ({
  className,
  status,
}: {
  className?: string;
  status: ModcpBoardStatus;
}) => {
  const size = cn("size-4 shrink-0", className);

  if (status === "in_progress") {
    return (
      <CircleNotchIcon
        aria-hidden
        className={cn(FEEDBACK_TONE_TEXT.info, size)}
      />
    );
  }
  if (status === "done") {
    return (
      <CheckCircleIcon
        aria-hidden
        className={cn(FEEDBACK_TONE_TEXT.success, size)}
        weight="duotone"
      />
    );
  }
  return (
    <WarningIcon
      aria-hidden
      className={cn(FEEDBACK_TONE_TEXT.warning, size)}
      weight="duotone"
    />
  );
};

export const boardCardId = (id: number): string => `report-${id}`;

const ExtraReports = ({ row }: { row: ModcpBoardReport }) => {
  const t = useTranslations("core.moderation.modcp.reports.board");
  if (row.relatedCount === 0) return null;

  return (
    <TooltipWithContent text={t("extra_reports", { count: row.relatedCount })}>
      <span
        aria-label={t("extra_reports", { count: row.relatedCount })}
        className="relative z-10 flex shrink-0 items-center gap-1"
        role="img"
      >
        <StackIcon aria-hidden className="size-3.5" weight="duotone" />
        <span aria-hidden className="inline-flex items-center">
          +<SlidingNumber value={row.relatedCount} />
        </span>
      </span>
    </TooltipWithContent>
  );
};

const CardMenu = ({
  canMoveDown,
  canMoveUp,
  onMove,
  onShift,
  row,
}: Partial<Pick<BoardCardProps, "canMoveDown" | "canMoveUp">> &
  Pick<BoardCardProps, "onMove" | "onShift" | "row">) => {
  const t = useTranslations("core.moderation.modcp");

  return (
    <span
      className="relative z-10 -me-1"
      onPointerDown={event => {
        event.stopPropagation();
      }}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={t("reports.board.actions", { id: row.id })}
              className="text-muted-foreground"
              size="icon-xs"
              variant="ghost"
            />
          }
        >
          <DotsThreeIcon aria-hidden className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem
            disabled={!canMoveUp}
            onClick={() => {
              onShift(row, -1);
            }}
          >
            <ArrowUpIcon aria-hidden />
            {t("reports.board.move_up")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!canMoveDown}
            onClick={() => {
              onShift(row, 1);
            }}
          >
            <ArrowDownIcon aria-hidden />
            {t("reports.board.move_down")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>{t("detail.status.move_to")}</DropdownMenuLabel>
          {MODCP_BOARD_STATUSES.filter(status => status !== row.status).map(
            status => (
              <DropdownMenuItem
                key={status}
                onClick={() => {
                  onMove(row, status);
                }}
              >
                <StatusLozenge status={status} />
              </DropdownMenuItem>
            ),
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
};

interface BoardCardProps {
  canMoveDown: boolean;
  canMoveUp: boolean;
  draggable?: boolean;
  list?: boolean;
  onMove: (row: ModcpBoardReport, to: ModcpBoardStatus) => void;
  onSelect: (id: number) => void;
  onShift: (row: ModcpBoardReport, step: -1 | 1) => void;
  /** Its place while a drag reorders the column, before the rows change. */
  order?: number;
  row: ModcpBoardReport;
  selected: boolean;
}

export const BoardCardBody = React.memo(function BoardCardBody({
  canMoveDown,
  canMoveUp,
  handle,
  list,
  onMove,
  onSelect,
  onShift,
  row,
  selected,
}: Partial<
  Pick<
    BoardCardProps,
    "canMoveDown" | "canMoveUp" | "onMove" | "onSelect" | "onShift" | "selected"
  >
> &
  Pick<BoardCardProps, "list" | "row"> & {
    handle?: React.ReactNode;
  }) {
  const t = useTranslations("core.moderation");
  const targetLabel = useTargetLabel();
  const title = row.title ?? t("modcp.reports.untitled");
  const assignee = row.assignee?.name ?? t("modcp.reports.unassigned");

  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5",
        list &&
          "@lg/report-card:grid-cols-[auto_minmax(0,1fr)_auto_auto] @lg/report-card:gap-x-3",
      )}
    >
      <div className="group/handle relative mt-0.5 size-4">
        <BoardStatusIcon
          className={
            handle
              ? "transition-opacity duration-150 group-hover/handle:opacity-0 group-has-focus-visible/handle:opacity-0 group-has-focus-visible/handle:transition-none motion-reduce:transition-none"
              : undefined
          }
          status={row.status}
        />
        {handle}
      </div>
      <div className="min-w-0 text-sm leading-snug font-medium">
        {onSelect ? (
          <Link
            aria-current={selected ? "true" : undefined}
            className="outline-none after:absolute after:inset-0 after:rounded-lg"
            draggable={false}
            onClick={event => {
              if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              onSelect(row.id);
            }}
            preload={false}
            to={`/modcp/reports/${row.id}`}
          >
            <span className="sr-only">
              {t("modcp.detail.title", { id: row.id })}{" "}
            </span>
            <span className="line-clamp-2 wrap-anywhere">{title}</span>
          </Link>
        ) : (
          <span className="line-clamp-2 wrap-anywhere">{title}</span>
        )}
      </div>
      <div
        className={cn(
          "col-3 row-1 -mt-0.5 flex",
          list &&
            "@lg/report-card:col-4 @lg/report-card:row-span-2 @lg/report-card:row-start-1 @lg/report-card:mt-0 @lg/report-card:self-center",
        )}
      >
        {onMove && onShift ? (
          <CardMenu
            canMoveDown={canMoveDown}
            canMoveUp={canMoveUp}
            onMove={onMove}
            onShift={onShift}
            row={row}
          />
        ) : (
          <span className="w-5" />
        )}
      </div>
      <p
        className={cn(
          "text-muted-foreground col-span-2 col-start-2 row-start-2 line-clamp-2 text-sm leading-snug wrap-anywhere",
          list && "@lg/report-card:col-span-1 @lg/report-card:col-start-2",
        )}
      >
        <ReportReasonLabel code={row.reason} /> ·{" "}
        {targetLabel(row.targetLabel, row.targetType)}{" "}
        <span className="tabular-nums">#{row.id}</span>
      </p>
      <div
        className={cn(
          "text-muted-foreground col-span-2 col-start-2 flex min-w-0 items-center gap-2 text-xs",
          list &&
            "@lg/report-card:col-span-1 @lg/report-card:col-start-3 @lg/report-card:row-span-2 @lg/report-card:row-start-1 @lg/report-card:max-w-52 @lg/report-card:gap-3 @lg/report-card:self-center",
        )}
      >
        <span className="me-auto flex min-w-0 items-center gap-1">
          <ClockIcon
            aria-hidden
            className="size-3.5 shrink-0"
            weight="duotone"
          />
          <span className="truncate">
            <DateFormat date={row.createdAt} />
          </span>
        </span>
        <ExtraReports row={row} />
        <TooltipWithContent text={assignee}>
          <span
            aria-label={assignee}
            className="relative z-10 flex size-5 shrink-0 items-center justify-center"
            role="img"
          >
            {row.assignee ? (
              <PersonAvatar person={row.assignee} size={20} />
            ) : (
              <UserIcon aria-hidden className="size-4" weight="duotone" />
            )}
          </span>
        </TooltipWithContent>
      </div>
    </div>
  );
});

export const BoardCard = React.memo(function BoardCard({
  canMoveDown,
  canMoveUp,
  draggable = true,
  list,
  onMove,
  onSelect,
  onShift,
  order,
  row,
  selected,
}: BoardCardProps) {
  const t = useTranslations("core.moderation.modcp.reports.board");
  const { attributes, isDragging, listeners, setActivatorNodeRef, setNodeRef } =
    useDraggable({
      data: { reportId: row.id },
      disabled: !draggable,
      id: boardCardId(row.id),
    });
  // Every card hears each drag change through dnd-kit's context; a stable
  // handle keeps that from re-rendering the card's body too.
  const handle = React.useMemo(
    () =>
      draggable ? (
        <button
          {...attributes}
          aria-label={t("drag", { id: row.id })}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 absolute -inset-1 z-10 flex size-6 cursor-grab items-center justify-center rounded-sm opacity-0 transition-opacity duration-150 outline-none group-hover/handle:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:transition-none active:cursor-grabbing motion-reduce:transition-none pointer-coarse:pointer-events-none"
          ref={setActivatorNodeRef}
          type="button"
        >
          <DotsSixVerticalIcon aria-hidden className="size-4" />
        </button>
      ) : null,
    [attributes, draggable, row.id, setActivatorNodeRef, t],
  );

  return (
    <li
      className={cn(
        BOARD_CARD_CLASS,
        "ease-fluid has-focus-visible:ring-ring touch-manipulation transition-[background-color,box-shadow] duration-150 select-none has-focus-visible:ring-2 has-focus-visible:transition-none motion-reduce:transition-none",
        selected
          ? "bg-primary/10 text-foreground ring-primary/50"
          : "hover:bg-accent hover:text-accent-foreground hover:ring-foreground/15",
        isDragging &&
          "bg-primary/5 text-foreground outline-primary/50 shadow-none ring-0 outline-2 -outline-offset-2 outline-dashed *:opacity-0",
      )}
      data-dock-part={draggable ? undefined : "card"}
      data-report-card={row.id}
      ref={setNodeRef}
      style={{ order, WebkitTouchCallout: "none" }}
      {...listeners}
    >
      <BoardCardBody
        canMoveDown={canMoveDown}
        canMoveUp={canMoveUp}
        handle={handle}
        list={list}
        onMove={onMove}
        onSelect={onSelect}
        onShift={onShift}
        row={row}
        selected={selected}
      />
    </li>
  );
});
