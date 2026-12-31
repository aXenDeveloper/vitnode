import { DndContext, DragOverlay } from "@dnd-kit/core";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import React from "react";
import { useTranslations } from "use-intl";

import { DragLift } from "@/lib/dnd/drag-lift";
import {
  DRAG_OVERLAY_LIFT_CLASS,
  LIFTED_DROP_ANIMATION,
} from "@/lib/dnd/drag-motion";

import type { ModcpBoardFilter, ModcpBoardStatus } from "../modcp-query";
import type { BoardPerson } from "./board-moves";
import type { BoardScope } from "./board-toolbar";

import { MODCP_BOARD_STATUSES } from "../modcp-query";
import { ModcpPluginMessages } from "../plugin-messages";
import { ReportFormDialog } from "../report-forms";
import { BOARD_CARD_CLASS, BoardCardBody } from "./board-card";
import { BoardColumn } from "./board-column";
import { collisionDetection } from "./board-dnd";
import { planBoardMove } from "./board-moves";
import { BoardToolbar } from "./board-toolbar";
import { useBoardColumns } from "./use-board-columns";
import { useBoardDrag } from "./use-board-drag";
import { useBoardFlip } from "./use-board-flip";
import { useBoardMoves } from "./use-board-moves";

export const ModcpReportsBoard = ({
  filter,
  me,
  onSelect,
  selectedId,
}: {
  filter: ModcpBoardFilter;
  me: BoardPerson;
  onSelect: (id: number) => void;
  selectedId?: number;
}) => {
  const t = useTranslations("core.moderation");
  const reduceMotion = useReducedMotion();
  const boardRef = React.useRef<HTMLDivElement>(null);
  const board = useBoardColumns(filter);
  const { allRows, columns, counts, queries } = board;
  const [scope, setScope] = React.useState<BoardScope>("all");
  const [list, setList] = React.useState(false);
  const prepareFlip = useBoardFlip(boardRef);
  const moves = useBoardMoves({ columns: board, me, prepareFlip });
  const drag = useBoardDrag({
    boardRef,
    columns: board,
    move: moves.move,
    prepareFlip,
  });
  const { active, target } = drag;

  const hintFor = (from: ModcpBoardStatus, to: ModcpBoardStatus): string => {
    const plan = planBoardMove(from, to);
    if (plan?.kind === "claim") return t("modcp.reports.board.hint_take");
    if (plan?.kind === "unassign") {
      return t("modcp.reports.board.hint_unassign");
    }
    if (plan?.kind === "resolve") return t("modcp.reports.board.hint_close");

    return t("modcp.reports.board.hint_reopen");
  };

  const showsSlot =
    active !== null && target !== null && target.status !== active.status;

  return (
    <ModcpPluginMessages labels={allRows.map(row => row.targetLabel)}>
      <DndContext
        accessibility={{
          announcements: drag.announcements,
          screenReaderInstructions: {
            draggable: t("modcp.reports.board.dnd.instructions"),
          },
        }}
        collisionDetection={collisionDetection}
        id="vitnode-modcp-board"
        modifiers={[restrictToWindowEdges]}
        onDragCancel={drag.reset}
        onDragEnd={drag.onDragEnd}
        onDragMove={drag.track}
        onDragOver={drag.track}
        onDragStart={drag.onDragStart}
        sensors={drag.sensors}
      >
        <div className="@container/board flex min-w-0 flex-col gap-3">
          <BoardToolbar
            counts={counts}
            list={list}
            onListChange={setList}
            onScopeChange={setScope}
            scope={scope}
          />
          <div
            className={cn(
              "grid min-w-0 items-start gap-2",
              scope === "all" && !list && "@min-[39rem]/board:grid-cols-3",
            )}
            ref={boardRef}
          >
            {MODCP_BOARD_STATUSES.map(status => {
              if (scope !== "all" && status !== scope) return null;
              const query = queries[status];
              const rows = columns[status];

              return (
                <BoardColumn
                  count={counts[status]}
                  draggable={scope === "all" && !list}
                  hasMore={query.hasNextPage}
                  isLoadingMore={query.isFetchingNextPage}
                  key={status}
                  list={list}
                  onLoadMore={() => {
                    void query.fetchNextPage();
                  }}
                  onMove={moves.onMove}
                  onSelect={onSelect}
                  onShift={moves.onShift}
                  reorder={
                    active?.status === status && target?.status === status
                      ? { id: active.id, index: target.index }
                      : null
                  }
                  rows={rows}
                  selectedId={selectedId}
                  slot={
                    showsSlot && target.status === status
                      ? {
                          height: drag.dragHeight,
                          hint: hintFor(active.status, status),
                          index: target.index,
                        }
                      : null
                  }
                  status={status}
                />
              );
            })}
          </div>
        </div>

        <DragOverlay
          dropAnimation={reduceMotion ? null : LIFTED_DROP_ANIMATION}
        >
          {active === null ? null : (
            <DragLift>
              <div
                className={cn(
                  BOARD_CARD_CLASS,
                  "size-full overflow-hidden",
                  DRAG_OVERLAY_LIFT_CLASS,
                )}
              >
                <BoardCardBody list={list} row={active} />
              </div>
            </DragLift>
          )}
        </DragOverlay>

        <ReportFormDialog
          kind={moves.pending?.kind ?? null}
          onClose={moves.onPendingClose}
          onDone={moves.onPendingDone}
          onReopened={moves.onReopened}
          report={moves.pending?.row ?? null}
        />
      </DndContext>
    </ModcpPluginMessages>
  );
};
