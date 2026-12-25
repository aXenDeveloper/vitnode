import { DASHBOARD_WIDGETS_MAX } from "@vitnode/api/lib/dashboard-widgets";

import type {
  AdminDashboardWidgetRows,
  AdminDashboardWidgetSpan,
  DashboardLayoutItem,
  DashboardWidgetOption,
} from "../widgets/types";
import type { Columns } from "./geometry";

import { nextInstanceId, widgetIdOf } from "../widgets/instance-id";
import { spanOf, widthOf } from "./geometry";

export type DashboardLayoutState = DashboardLayoutItem[];

export type DashboardLayoutAction =
  | {
      id: string;
      rows?: AdminDashboardWidgetRows;
      type: "resize";
      columns?: Columns;
      sibling?: { id: string; columns: Columns };
      gesture?: symbol;
    }
  | { id: string; type: "remove" | "lock" }
  | { type: "undo" | "redo" }
  | { type: "arrange" | "reset" | "sync"; state: DashboardLayoutState }
  | { type: "duplicate"; id: string; reserved: string[] }
  | { type: "swap"; id: string; other: string }
  | { index: number; toIndex: number; type: "move" }
  | {
      index?: number;
      reserved?: string[];
      type: "add";
      widget: DashboardWidgetOption;
    };

const moveItem = <T>(items: T[], from: number, to: number): T[] => {
  if (from === to || from < 0 || from >= items.length) return items;

  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(Math.min(Math.max(to, 0), next.length), 0, item);

  return next;
};

export const dashboardLayoutReducer = (
  state: DashboardLayoutState,
  action: DashboardLayoutAction,
): DashboardLayoutState => {
  if (
    "id" in action &&
    action.type !== "lock" &&
    state.find(item => item.id === action.id)?.locked
  )
    return state;
  switch (action.type) {
    case "arrange":
    case "reset":
      return action.state;
    case "lock":
      return state.map(item =>
        item.id === action.id ? { ...item, locked: !item.locked } : item,
      );
    case "duplicate": {
      const source = state.find(item => item.id === action.id);
      if (!source || state.length >= DASHBOARD_WIDGETS_MAX) return state;
      const id = nextInstanceId(widgetIdOf(source.id), [
        ...action.reserved,
        ...state.map(item => item.id),
      ]);
      const next = [...state];
      next.splice(state.indexOf(source) + 1, 0, {
        ...source,
        id,
        copyFrom: source.copyFrom ?? source.id,
      });
      return next;
    }
    case "swap": {
      const left = state.find(item => item.id === action.id),
        right = state.find(item => item.id === action.other);
      if (!left || !right || right.locked) return state;
      return state.map(item =>
        item === left ? right : item === right ? left : item,
      );
    }
    case "add": {
      if (state.length >= DASHBOARD_WIDGETS_MAX) return state;
      const taken = state.map(item => item.id);
      // One copy only, unless the widget says otherwise.
      if (!action.widget.allowMultiple && taken.includes(action.widget.id)) {
        return state;
      }

      const item: DashboardLayoutItem = {
        id: nextInstanceId(action.widget.id, [
          ...taken,
          ...(action.reserved ?? []),
        ]),
        span: Math.max(
          action.widget.defaultSpan,
          action.widget.minSpan,
        ) as AdminDashboardWidgetSpan,
        rows: action.widget.defaultRows,
      };
      const next = [...state];
      next.splice(action.index ?? next.length, 0, item);

      return next;
    }

    case "move":
      if (state[action.index]?.locked || state[action.toIndex]?.locked)
        return state;
      if (!state.some(item => item.locked))
        return moveItem(state, action.index, action.toIndex);
      {
        const free = state.filter(item => !item.locked);
        const moved = moveItem(
          free,
          free.indexOf(state[action.index]),
          free.indexOf(state[action.toIndex]),
        );
        let index = 0;
        return state.map(item => (item.locked ? item : moved[index++]));
      }

    case "remove": {
      const next = state.filter(item => item.id !== action.id);

      return next.length === state.length ? state : next;
    }

    case "resize":
      return state.map(item => {
        if (item.locked) return item;
        if (action.sibling?.id === item.id)
          return {
            ...item,
            columns: action.sibling.columns,
            span: spanOf(action.sibling.columns),
          };
        if (item.id !== action.id) return item;
        return {
          ...item,
          rows: action.rows ?? item.rows,
          ...(action.columns
            ? { columns: action.columns, span: spanOf(action.columns) }
            : {}),
        };
      });
    default:
      return state;
  }
};

/** True when the admin has actually changed something worth saving. */
export const isLayoutDirty = (
  a: DashboardLayoutState,
  b: DashboardLayoutState,
): boolean => {
  if (a.length !== b.length) return true;

  return a.some((item, index) => {
    const other = b[index];

    return (
      item.id !== other.id ||
      widthOf(item) !== widthOf(other) ||
      !!item.locked !== !!other.locked ||
      item.copyFrom !== other.copyFrom ||
      item.rows !== other.rows
    );
  });
};

export const withSavedSettings = (
  items: DashboardLayoutState,
  saved: DashboardLayoutState,
): DashboardLayoutState => {
  const settings = new Map(saved.map(item => [item.id, item.settings]));

  return items.map(item =>
    settings.has(item.id) ? { ...item, settings: settings.get(item.id) } : item,
  );
};
