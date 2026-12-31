import { useQueryClient } from "@tanstack/react-query";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ReportState } from "../../moderation-mutations";
import type { ModcpBoardReport, ModcpBoardStatus } from "../modcp-query";
import type { BoardOverride, BoardPerson, BoardPlace } from "./board-moves";
import type { BoardColumns } from "./use-board-columns";

import {
  assignReport,
  claimReport,
  placeReport,
} from "../../moderation-mutations";
import { invalidateModcp } from "../modcp-query";
import { useReportFailure } from "../report-forms";
import { optimisticOverride, planBoardMove } from "./board-moves";

type Pending = null | {
  kind: "reopen" | "resolve";
  place: BoardPlace | null;
  row: ModcpBoardReport;
  to: ModcpBoardStatus;
};

/**
 * Moves reports between and within columns. The card moves at once; closing
 * and reopening stay `pending` until their dialog is done.
 */
export const useBoardMoves = ({
  columns: { columns, setOverrides },
  me,
  prepareFlip,
}: {
  columns: BoardColumns;
  me: BoardPerson;
  prepareFlip: () => void;
}) => {
  const t = useTranslations("core.moderation");
  const queryClient = useQueryClient();
  const fail = useReportFailure();
  const [pending, setPending] = React.useState<Pending>(null);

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

  const onPendingClose = () => {
    if (pending !== null) setOverride(pending.row.id, null);
    setPending(null);
  };

  const onPendingDone = async (saved: boolean) => {
    setPending(null);
    if (pending === null) return;
    if (saved) await savePlace(pending.row.id, pending.place);
    await settle(pending.row.id);
  };

  return {
    move,
    onMove,
    onPendingClose,
    onPendingDone,
    onReopened,
    onShift,
    pending,
  };
};
