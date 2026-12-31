import { useDroppable } from "@dnd-kit/core";
import { CaretDownIcon, FlagIcon } from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { Button } from "@/components/ui/button";
import { EmptyMessage } from "@/components/ui/empty";
import { SlidingNumber } from "@/components/ui/sliding-number";

import type { ModcpBoardReport, ModcpBoardStatus } from "../modcp-query";

import { BoardCard, BoardStatusIcon } from "./board-card";
import { columnDropId } from "./board-dnd";

const MIN_SLOT_HEIGHT = 96;

const DropSlot = ({ height, hint }: { height: number; hint: string }) => (
  <li
    aria-hidden="true"
    className="border-primary/40 bg-primary/5 text-primary animate-in fade-in flex items-center justify-center rounded-lg border-2 border-dashed px-3 text-center text-xs font-medium duration-150 motion-reduce:animate-none"
    data-board-slot
    style={{ height: Math.max(height, MIN_SLOT_HEIGHT) }}
  >
    {hint}
  </li>
);

export const BoardColumn = ({
  count,
  draggable,
  hasMore,
  isLoadingMore,
  list,
  onLoadMore,
  onMove,
  onSelect,
  onShift,
  reorder,
  rows,
  selectedId,
  slot,
  status,
}: {
  count: number;
  draggable: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  list: boolean;
  onLoadMore: () => void;
  onMove: (row: ModcpBoardReport, to: ModcpBoardStatus) => void;
  onSelect: (id: number) => void;
  onShift: (row: ModcpBoardReport, step: -1 | 1) => void;
  /** The column's own card while it's dragged to another spot in it. */
  reorder: null | { id: number; index: number };
  rows: ModcpBoardReport[];
  selectedId?: number;
  slot: null | { height: number; hint: string; index: number };
  status: ModcpBoardStatus;
}) => {
  const t = useTranslations("core.moderation.modcp.reports.board");
  const statusLabel = useTranslations("core.moderation.statuses");
  const headingId = React.useId();
  const { setNodeRef } = useDroppable({ id: columnDropId(status) });
  const slotElement =
    slot === null ? null : (
      <DropSlot height={slot.height} hint={slot.hint} key="board-slot" />
    );

  // The rows stay put in the DOM until the drop: moving the dragged card's node
  // would cut off the touch that is dragging it.
  const orderOf = (id: number, index: number): number | undefined => {
    if (reorder === null) return undefined;
    if (id === reorder.id) return reorder.index;
    const from = rows.findIndex(row => row.id === reorder.id);
    const place = from !== -1 && index > from ? index - 1 : index;

    return place < reorder.index ? place : place + 1;
  };

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "bg-muted/65 text-foreground flex min-w-0 flex-col gap-1 rounded-xl p-1 ring-2 ring-transparent transition-[box-shadow,background-color] duration-150 ease-out motion-reduce:transition-none",
        slot !== null && "bg-primary/5 ring-primary/20",
      )}
      data-board-column={status}
      data-dock-part="column"
      ref={setNodeRef}
    >
      <h2
        className={cn(
          "text-muted-foreground flex min-h-9 items-center gap-2 px-2 text-xs font-medium tracking-wide uppercase",
          !list && "justify-between",
        )}
        id={headingId}
      >
        <BoardStatusIcon status={status} />
        <span data-dock-part="label">{statusLabel(status)}</span>
        <SlidingNumber
          className="bg-foreground/5 text-muted-foreground h-5 min-w-5 justify-center rounded-md px-1.5"
          data-dock-part="label"
          value={count}
        />
      </h2>

      {rows.length === 0 && slot === null ? (
        <EmptyMessage
          illustration="reports"
          icon={<FlagIcon aria-hidden weight="duotone" />}
        >
          {t("nothing_here")}
        </EmptyMessage>
      ) : (
        <ul
          className={cn(
            "grid min-w-0 gap-1",
            !draggable &&
              !list &&
              "@md/board:grid-cols-2 @min-[39rem]/board:grid-cols-3",
          )}
        >
          {rows.map((row, index) => (
            <React.Fragment key={row.id}>
              {slot?.index === index ? slotElement : null}
              <BoardCard
                canMoveDown={index < rows.length - 1}
                canMoveUp={index > 0}
                draggable={draggable}
                list={list}
                onMove={onMove}
                onSelect={onSelect}
                onShift={onShift}
                order={orderOf(row.id, index)}
                row={row}
                selected={selectedId === row.id}
              />
            </React.Fragment>
          ))}
          {slot !== null && slot.index >= rows.length ? slotElement : null}
        </ul>
      )}

      {hasMore ? (
        <Button
          className="w-full"
          isLoading={isLoadingMore}
          onClick={onLoadMore}
          size="sm"
          variant="ghost"
        >
          <CaretDownIcon aria-hidden />
          {t("show_more")}
        </Button>
      ) : null}
    </section>
  );
};
