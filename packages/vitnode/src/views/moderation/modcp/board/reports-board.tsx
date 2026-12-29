import type {
  Announcements,
  CollisionDetection,
  DragEndEvent,
  DragMoveEvent,
  DragOverEvent,
  DragStartEvent,
  KeyboardCoordinateGetter,
} from "@dnd-kit/core";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import { ArrowClockwiseIcon, CaretDownIcon } from "@phosphor-icons/react/ssr";
import {
  useQueryClient,
  useSuspenseInfiniteQuery,
} from "@tanstack/react-query";
import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { LayoutFlipTarget, LayoutSnapshot } from "@/lib/dnd/layout-flip";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { DragLift } from "@/lib/dnd/drag-lift";
import {
  DRAG_OVERLAY_LIFT_CLASS,
  LIFTED_DROP_ANIMATION,
} from "@/lib/dnd/drag-motion";
import { playLayoutFlip, snapshotLayout } from "@/lib/dnd/layout-flip";
import { FinePointerSensor } from "@/lib/dnd/sensors";

import type { ReportState } from "../../moderation-mutations";
import type {
  ModcpBoardFilter,
  ModcpBoardReport,
  ModcpBoardStatus,
} from "../modcp-query";
import type { BoardOverride, BoardPerson, BoardPlace } from "./board-moves";
import type { BoardScope } from "./board-toolbar";

import {
  assignReport,
  claimReport,
  placeReport,
} from "../../moderation-mutations";
import {
  invalidateModcp,
  MODCP_BOARD_STATUSES,
  modcpBoardColumnQueryOptions,
  ModcpRequestError,
} from "../modcp-query";
import { ModcpPluginMessages } from "../plugin-messages";
import { ReportFormDialog, useReportFailure } from "../report-forms";
import {
  BOARD_CARD_CLASS,
  BoardCard,
  BoardCardBody,
  BoardStatusIcon,
} from "./board-card";
import {
  boardColumns,
  columnCount,
  optimisticOverride,
  placeAt,
  planBoardMove,
} from "./board-moves";
import { columnSlots } from "./board-slots";
import { BoardToolbar } from "./board-toolbar";

const COLUMN_PREFIX = "column-";

const CARDS: LayoutFlipTarget = {
  flat: true,
  keyOf: node => node.dataset.reportCard,
  selector: "[data-report-card]",
};

const MIN_SLOT_HEIGHT = 96;

const reportIdOf = (id: number | string): null | number => {
  const match = /^report-(\d+)$/.exec(String(id));

  return match ? Number(match[1]) : null;
};

const columnStatusOf = (
  id: null | number | string | undefined,
): ModcpBoardStatus | null => {
  if (id === null || id === undefined) return null;
  const value = String(id);
  if (!value.startsWith(COLUMN_PREFIX)) return null;
  const status = value.slice(COLUMN_PREFIX.length);

  return (MODCP_BOARD_STATUSES as readonly string[]).includes(status)
    ? (status as ModcpBoardStatus)
    : null;
};

const ARROW_STEP: Record<string, -1 | 1> = {
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -1,
};

/** Up and down step through a column's slots, left and right change column. */
const boardCoordinates: KeyboardCoordinateGetter = (
  event,
  { context: { active, collisionRect, droppableContainers, droppableRects } },
) => {
  const step = ARROW_STEP[event.code];
  const id = active === null ? null : reportIdOf(active.id);
  if (step === undefined || !collisionRect || id === null) return undefined;
  event.preventDefault();

  const columns = droppableContainers
    .getEnabled()
    .flatMap(container => {
      const rect = droppableRects.get(container.id);
      const node = container.node.current;

      return rect && node ? [{ node, rect }] : [];
    })
    .sort(
      (left, right) =>
        left.rect.left - right.rect.left || left.rect.top - right.rect.top,
    );

  const centerX = collisionRect.left + collisionRect.width / 2;
  const centerY = collisionRect.top + collisionRect.height / 2;
  const current = columns.findIndex(
    ({ rect }) =>
      centerX >= rect.left &&
      centerX <= rect.left + rect.width &&
      centerY >= rect.top &&
      centerY <= rect.top + rect.height,
  );
  const from = columns[current];
  const next =
    columns[Math.min(columns.length - 1, Math.max(0, current + step))];
  if (!next) return undefined;

  const goTo = ({ rect }: (typeof columns)[number], y: number | undefined) => ({
    x: rect.left + (rect.width - collisionRect.width) / 2,
    y: y ?? collisionRect.top,
  });
  const nextSlots = columnSlots(next.node, id);

  if (event.code === "ArrowLeft" || event.code === "ArrowRight" || !from) {
    return goTo(next, nextSlots.tops[nextSlots.indexAt(collisionRect.top)]);
  }

  const slots = columnSlots(from.node, id);
  const y = slots.tops[slots.indexAt(collisionRect.top) + step];
  if (y !== undefined) return goTo(from, y);
  // On a narrow screen the columns are stacked, so the next one is just past.
  if (next === from || next.rect.left !== from.rect.left) return undefined;

  return goTo(next, step === 1 ? nextSlots.tops[0] : nextSlots.tops.at(-1));
};

// Stable options: new ones would hand every card a new drag context, and
// re-render it, each time the board renders.
const POINTER_SENSOR = { activationConstraint: { distance: 8 } };
const TOUCH_SENSOR = { activationConstraint: { delay: 200, tolerance: 8 } };
const KEYBOARD_SENSOR = { coordinateGetter: boardCoordinates };

const collisionDetection: CollisionDetection = args => {
  const within = pointerWithin(args);

  return within.length > 0 ? within : rectIntersection(args);
};

interface BoardTarget {
  /** Counted without the dragged card. */
  index: number;
  status: ModcpBoardStatus;
}

type Pending = null | {
  kind: "reopen" | "resolve";
  place: BoardPlace | null;
  row: ModcpBoardReport;
  to: ModcpBoardStatus;
};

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

type ColumnReorder = null | { id: number; index: number };

// Keep the nodes in place during a drag so the active card retains the touch.
// Locate the dragged card once for all the rows in this column.
const columnOrder = (rows: ModcpBoardReport[], reorder: ColumnReorder) => {
  const from =
    reorder === null ? -1 : rows.findIndex(row => row.id === reorder.id);

  return (id: number, index: number): number | undefined => {
    if (reorder === null) return undefined;
    if (id === reorder.id) return reorder.index;
    const place = from !== -1 && index > from ? index - 1 : index;

    return place < reorder.index ? place : place + 1;
  };
};

const BoardColumnFooter = ({
  failed,
  hasMore,
  isLoadingMore,
  onLoadMore,
  status,
}: {
  failed: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  status: ModcpBoardStatus;
}) => {
  const t = useTranslations("core.moderation.modcp.reports.board");
  const statusLabel = useTranslations("core.moderation.statuses");
  const errors = useTranslations("core.global.errors");

  if (!hasMore && !failed) return null;
  const label = failed ? errors("try_again") : t("show_more");
  const Icon = failed ? ArrowClockwiseIcon : CaretDownIcon;

  return (
    <>
      {failed && (
        <p className="text-destructive px-2 py-1 text-sm" role="alert">
          {errors("title")}
        </p>
      )}
      <Button
        aria-label={`${label} · ${statusLabel(status)}`}
        className="w-full"
        isLoading={isLoadingMore}
        onClick={onLoadMore}
        size="sm"
        type="button"
        variant={failed ? "outline" : "ghost"}
      >
        <Icon aria-hidden />
        {label}
      </Button>
    </>
  );
};

const BoardColumn = ({
  count,
  draggable,
  failed,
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
  failed: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  list: boolean;
  onLoadMore: () => void;
  onMove: (row: ModcpBoardReport, to: ModcpBoardStatus) => void;
  onSelect: (id: number) => void;
  onShift: (row: ModcpBoardReport, step: -1 | 1) => void;
  /** The column's own card while it's dragged to another spot in it. */
  reorder: ColumnReorder;
  rows: ModcpBoardReport[];
  selectedId?: number;
  slot: null | { height: number; hint: string; index: number };
  status: ModcpBoardStatus;
}) => {
  const t = useTranslations("core.moderation.modcp.reports.board");
  const statusLabel = useTranslations("core.moderation.statuses");
  const headingId = React.useId();
  const { setNodeRef } = useDroppable({ id: `${COLUMN_PREFIX}${status}` });
  const slotElement =
    slot === null ? null : (
      <DropSlot height={slot.height} hint={slot.hint} key="board-slot" />
    );

  const orderOf = columnOrder(rows, reorder);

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

      {rows.length === 0 && slot === null && !failed ? (
        <p className="text-muted-foreground px-1 py-6 text-center text-sm leading-relaxed">
          {t("nothing_here")}
        </p>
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

      <BoardColumnFooter
        failed={failed}
        hasMore={hasMore}
        isLoadingMore={isLoadingMore}
        onLoadMore={onLoadMore}
        status={status}
      />
    </section>
  );
};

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
  const errors = useTranslations("core.global.errors");
  const queryClient = useQueryClient();
  const reduceMotion = useReducedMotion();
  const fail = useReportFailure();
  const newColumn = useSuspenseInfiniteQuery(
    modcpBoardColumnQueryOptions("new", filter),
  );
  const progressColumn = useSuspenseInfiniteQuery(
    modcpBoardColumnQueryOptions("in_progress", filter),
  );
  const doneColumn = useSuspenseInfiniteQuery(
    modcpBoardColumnQueryOptions("done", filter),
  );
  const queries = {
    done: doneColumn,
    in_progress: progressColumn,
    new: newColumn,
  };

  const [scope, setScope] = React.useState<BoardScope>("all");
  const [list, setList] = React.useState(false);
  const [overrides, setOverrides] = React.useState<
    ReadonlyMap<number, BoardOverride>
  >(() => new Map());
  const [activeId, setActiveId] = React.useState<null | number>(null);
  const [target, setTarget] = React.useState<BoardTarget | null>(null);
  const [dragHeight, setDragHeight] = React.useState(0);
  const [pending, setPending] = React.useState<Pending>(null);
  const boardRef = React.useRef<HTMLDivElement>(null);
  const flipFromRef = React.useRef<LayoutSnapshot | null>(null);
  // What the screen reader hears next, so it outlives the drag's own state.
  const targetRef = React.useRef<BoardTarget | null>(null);

  const loaded = {
    done: doneColumn.data.pages.flatMap(page => page.items),
    in_progress: progressColumn.data.pages.flatMap(page => page.items),
    new: newColumn.data.pages.flatMap(page => page.items),
  };
  const columns = boardColumns({ loaded, overrides });
  const countFor = (status: ModcpBoardStatus) =>
    columnCount({
      loaded,
      overrides,
      status,
      total: queries[status].data.pages[0]?.total ?? 0,
    });
  const counts = {
    done: countFor("done"),
    in_progress: countFor("in_progress"),
    new: countFor("new"),
  };
  const allRows = [...columns.new, ...columns.in_progress, ...columns.done];
  const active =
    activeId === null
      ? null
      : (allRows.find(row => row.id === activeId) ?? null);

  const prepareFlip = () => {
    if (reduceMotion) return;
    flipFromRef.current ??= snapshotLayout(boardRef.current, CARDS);
  };

  React.useLayoutEffect(() => {
    playLayoutFlip(boardRef.current, flipFromRef.current, CARDS);
    flipFromRef.current = null;
  });

  const setOverride = (id: number, next: BoardOverride | null) => {
    prepareFlip();
    setOverrides(current => {
      const copy = new Map(current);
      if (next === null) copy.delete(id);
      else copy.set(id, next);

      return copy;
    });
  };

  const settle = async (id: number) => {
    await invalidateModcp(queryClient);
    setOverride(id, null);
  };

  const hintFor = (from: ModcpBoardStatus, to: ModcpBoardStatus): string => {
    const plan = planBoardMove(from, to);
    if (plan?.kind === "claim") return t("modcp.reports.board.hint_take");
    if (plan?.kind === "unassign") {
      return t("modcp.reports.board.hint_unassign");
    }
    if (plan?.kind === "resolve") return t("modcp.reports.board.hint_close");

    return t("modcp.reports.board.hint_reopen");
  };

  const savePlace = async (id: number, place: BoardPlace | null) => {
    if (place !== null) fail(await placeReport({ ...place, id }));
  };

  const move = async (
    row: ModcpBoardReport,
    to: ModcpBoardStatus,
    place: BoardPlace | null = null,
  ) => {
    const plan = planBoardMove(row.status, to);
    if (plan === null && place === null) return;

    setOverride(row.id, optimisticOverride({ me, place, row, to }));

    if (plan === null) {
      await savePlace(row.id, place);
      await settle(row.id);

      return;
    }

    if (plan.kind === "resolve" || plan.kind === "reopen") {
      setPending({ kind: plan.kind, place, row, to });

      return;
    }

    const result =
      plan.kind === "claim"
        ? await claimReport({ expectedVersion: row.version, id: row.id })
        : await assignReport({
            assigneeId: null,
            expectedVersion: row.version,
            id: row.id,
          });

    if (!fail(result)) {
      await savePlace(row.id, place);
      if (plan.kind === "claim") {
        toast.success(t("modcp.detail.assignment.claimed"), {
          description: t("modcp.detail.assignment.claimed_desc"),
        });
      } else {
        toast.success(t("modcp.reports.board.unassigned"), {
          description: t("modcp.reports.board.unassigned_desc"),
        });
      }
    }
    await settle(row.id);
  };

  const shift = async (row: ModcpBoardReport, step: -1 | 1) => {
    const rows = columns[row.status];
    const neighbour = rows[rows.findIndex(({ id }) => id === row.id) + step];
    if (!neighbour) return;
    await move(row, row.status, {
      anchorId: neighbour.id,
      side: step === -1 ? "above" : "below",
    });
  };

  const moveRef = React.useRef({ move, shift });
  React.useLayoutEffect(() => {
    moveRef.current = { move, shift };
  });
  // One identity for the board's lifetime, so the memoized cards hold.
  const onMove = React.useCallback(
    (row: ModcpBoardReport, to: ModcpBoardStatus) => {
      void moveRef.current.move(row, to);
    },
    [],
  );
  const onShift = React.useCallback((row: ModcpBoardReport, step: -1 | 1) => {
    void moveRef.current.shift(row, step);
  }, []);

  const onReopened = async (state: ReportState) => {
    if (pending === null) return;
    const { row, to } = pending;
    if (to === "in_progress" && state.status === "new") {
      fail(await claimReport({ expectedVersion: state.version, id: row.id }));
    }
    if (to === "new" && state.status === "in_progress") {
      fail(
        await assignReport({
          assigneeId: null,
          expectedVersion: state.version,
          id: row.id,
        }),
      );
    }
  };

  const sensors = useSensors(
    useSensor(FinePointerSensor, POINTER_SENSOR),
    useSensor(TouchSensor, TOUCH_SENSOR),
    useSensor(KeyboardSensor, KEYBOARD_SENSOR),
  );

  const statusName = (status: ModcpBoardStatus) => t(`statuses.${status}`);

  const othersIn = (status: ModcpBoardStatus, id: number) =>
    columns[status].filter(row => row.id !== id);

  const describe = (key: "dropped" | "over", id: number): string => {
    const at = targetRef.current;
    if (at === null) return t("modcp.reports.board.dnd.outside", { id });
    const isOwnColumn = columns[at.status].some(row => row.id === id);

    return t(`modcp.reports.board.dnd.${key}`, {
      column: statusName(at.status),
      id,
      position: at.index + 1,
      total: counts[at.status] + (isOwnColumn ? 0 : 1),
    });
  };

  const announcements: Announcements = {
    onDragCancel: ({ active: dragged }) =>
      t("modcp.reports.board.dnd.cancelled", {
        id: reportIdOf(dragged.id) ?? 0,
      }),
    onDragEnd: ({ active: dragged }) => {
      const id = reportIdOf(dragged.id) ?? 0;

      return targetRef.current === null
        ? t("modcp.reports.board.dnd.cancelled", { id })
        : describe("dropped", id);
    },
    onDragMove: ({ active: dragged }) =>
      describe("over", reportIdOf(dragged.id) ?? 0),
    onDragOver: ({ active: dragged }) =>
      describe("over", reportIdOf(dragged.id) ?? 0),
    onDragStart: ({ active: dragged }) =>
      t("modcp.reports.board.dnd.picked_up", {
        id: reportIdOf(dragged.id) ?? 0,
      }),
  };

  const targetOf = ({
    active: dragged,
    over,
  }: Pick<DragOverEvent, "active" | "over">): BoardTarget | null => {
    const status = columnStatusOf(over?.id);
    const id = reportIdOf(dragged.id);
    const top = dragged.rect.current.translated?.top;
    const column = boardRef.current?.querySelector<HTMLElement>(
      `[data-board-column="${status}"]`,
    );
    if (status === null || id === null || top === undefined || !column) {
      return null;
    }

    return { index: columnSlots(column, id).indexAt(top), status };
  };

  const onDragStart = ({ active: dragged }: DragStartEvent) => {
    targetRef.current = null;
    setActiveId(reportIdOf(dragged.id));
    setDragHeight(dragged.rect.current.initial?.height ?? 0);
  };

  const track = (event: DragMoveEvent | DragOverEvent) => {
    const height = event.active.rect.current.initial?.height ?? 0;
    if (height !== dragHeight) setDragHeight(height);
    const next = targetOf(event);
    const last = targetRef.current;
    if (next?.status === last?.status && next?.index === last?.index) return;
    targetRef.current = next;
    prepareFlip();
    setTarget(next);
  };

  const reset = () => {
    prepareFlip();
    setActiveId(null);
    setTarget(null);
  };

  const onDragEnd = (event: DragEndEvent) => {
    const at = targetOf(event);
    const row = active;
    targetRef.current = at;
    reset();
    if (row === null || at === null) return;
    const from = columns[row.status].findIndex(({ id }) => id === row.id);
    if (at.status === row.status && at.index === from) return;
    void move(row, at.status, placeAt(othersIn(at.status, row.id), at.index));
  };

  const showsSlot =
    active !== null && target !== null && target.status !== active.status;

  // Suspense keeps previously loaded pages on a failed refresh. Stop showing
  // the board when the current account has lost access.
  if (
    Object.values(queries).some(
      ({ error }) =>
        error instanceof ModcpRequestError &&
        (error.status === 401 || error.status === 403),
    )
  ) {
    return (
      <Alert variant="warning">
        <AlertDescription>{errors("403.desc")}</AlertDescription>
      </Alert>
    );
  }

  return (
    <ModcpPluginMessages labels={allRows.map(row => row.targetLabel)}>
      <DndContext
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable: t("modcp.reports.board.dnd.instructions"),
          },
        }}
        collisionDetection={collisionDetection}
        id="vitnode-modcp-board"
        modifiers={[restrictToWindowEdges]}
        onDragCancel={reset}
        onDragEnd={onDragEnd}
        onDragMove={track}
        onDragOver={track}
        onDragStart={onDragStart}
        sensors={sensors}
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
                  failed={query.isError}
                  hasMore={query.hasNextPage}
                  isLoadingMore={query.isFetching}
                  key={status}
                  list={list}
                  onLoadMore={() => {
                    if (query.isRefetchError) {
                      void query.refetch();
                    } else {
                      void query.fetchNextPage();
                    }
                  }}
                  onMove={onMove}
                  onSelect={onSelect}
                  onShift={onShift}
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
                          height: dragHeight,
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
          kind={pending?.kind ?? null}
          onClose={() => {
            if (pending !== null) setOverride(pending.row.id, null);
            setPending(null);
          }}
          onDone={async () => {
            setPending(null);
            if (pending === null) return;
            await savePlace(pending.row.id, pending.place);
            await settle(pending.row.id);
          }}
          onReopened={onReopened}
          report={pending?.row ?? null}
        />
      </DndContext>
    </ModcpPluginMessages>
  );
};
