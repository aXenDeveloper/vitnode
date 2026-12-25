import type {
  DashboardLayoutAction,
  DashboardLayoutState,
} from "./layout-reducer";

import {
  dashboardLayoutReducer,
  isLayoutDirty,
  withSavedSettings,
} from "./layout-reducer";

export interface BoardHistory {
  past: DashboardLayoutState[];
  present: DashboardLayoutState;
  future: DashboardLayoutState[];
  gesture?: symbol;
}
export const initialHistory = (
  present: DashboardLayoutState,
): BoardHistory => ({ present, past: [], future: [] });

export const updateHistory = (
  state: BoardHistory,
  action: DashboardLayoutAction,
): BoardHistory => {
  const { present, past, future } = state;
  if (action.type === "sync") {
    const merge = (items: DashboardLayoutState) =>
      withSavedSettings(items, action.state);
    return {
      ...state,
      present: merge(present),
      past: past.map(merge),
      future: future.map(merge),
    };
  }
  if (action.type === "reset") return initialHistory(action.state);
  if (action.type === "undo")
    return past.length
      ? {
          present: past[past.length - 1],
          past: past.slice(0, -1),
          future: [present, ...future],
        }
      : state;
  if (action.type === "redo")
    return future.length
      ? {
          present: future[0],
          past: [...past, present],
          future: future.slice(1),
        }
      : state;
  const next = dashboardLayoutReducer(present, action);
  if (!isLayoutDirty(present, next)) return state;
  const gesture = action.type === "resize" ? action.gesture : undefined;
  if (
    gesture &&
    gesture === state.gesture &&
    past.length &&
    !isLayoutDirty(past[past.length - 1], next)
  )
    return { past: past.slice(0, -1), present: next, future: [] };
  return {
    present: next,
    past:
      gesture && gesture === state.gesture
        ? past
        : [...past.slice(-49), present],
    future: [],
    gesture,
  };
};
