import { useSuspenseInfiniteQuery } from "@tanstack/react-query";
import React from "react";

import type { ModcpBoardFilter, ModcpBoardStatus } from "../modcp-query";
import type { BoardOverride } from "./board-moves";

import { modcpBoardColumnQueryOptions } from "../modcp-query";
import { boardColumns, columnCount } from "./board-moves";

/** The three columns as loaded, with the moves still being saved on top. */
export const useBoardColumns = (filter: ModcpBoardFilter) => {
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

  const [overrides, setOverrides] = React.useState<
    ReadonlyMap<number, BoardOverride>
  >(() => new Map());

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

  return { allRows, columns, counts, queries, setOverrides };
};

export type BoardColumns = ReturnType<typeof useBoardColumns>;
