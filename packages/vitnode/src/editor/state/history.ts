import type { VisualEditorAction, VisualEditorState } from "./types";

import {
  findArea,
  initialVisualEditorState,
  sameNodeRef,
  sameNodes,
  sameValue,
  visualEditorReducer,
} from "./reducer";

const HISTORY_LIMIT = 40;

interface Edit {
  action: VisualEditorAction;
  at: number;
  gesture: number | null;
}

interface History {
  previous: readonly VisualEditorState[];
  current: VisualEditorState;
  next: readonly VisualEditorState[];
  last: Edit | null;
}

export const initialHistory: History = {
  current: initialVisualEditorState,
  last: null,
  next: [],
  previous: [],
};

const fieldNames = (
  action: Extract<VisualEditorAction, { type: "update" }>,
): string[] => [...Object.keys(action.data), ...(action.remove ?? [])].sort();

const sameGesture = (history: History, edit: Edit): boolean => {
  const { last } = history;
  if (!last) return false;

  const before = last.action;
  const after = edit.action;
  if (
    before.type === "update-area-layout" &&
    after.type === "update-area-layout"
  ) {
    if (!sameNodeRef(before.ref, after.ref)) return false;
    if (edit.gesture !== null && last.gesture === edit.gesture) return true;
    const initial = history.previous.at(-1);
    if (!initial || edit.at - last.at > 700) return false;
    const { sectionTitle: previousTitle, ...previous } = before.layout;
    const { sectionTitle, ...next } = after.layout;
    return (
      sectionTitle !== previousTitle &&
      sameValue(previous, next) &&
      findArea(initial, before.ref)?.area.layout.sectionTitle !== previousTitle
    );
  }

  if (
    before.type !== "update" ||
    after.type !== "update" ||
    !sameNodeRef(before.ref, after.ref) ||
    edit.at - last.at > 700
  )
    return false;
  const keys = fieldNames(before);
  const fields = fieldNames(after);
  return (
    fields.length === keys.length &&
    keys.every((key, index) => key === fields[index])
  );
};

/** Keep immutable draft states, sharing untouched zones. A changed server baseline
 * or zone registration must never be rolled back by an editor shortcut. */
export const historyReducer = (
  history: History,
  edit: Edit | "undo" | "redo",
): History => {
  const { current, previous, next } = history;
  if (edit === "undo" || edit === "redo") {
    const undo = edit === "undo";
    const target = (undo ? previous : next).at(-1);
    if (!target) return history;

    return {
      current: { ...target, droppedZoneIds: current.droppedZoneIds },
      last: null,
      previous: undo ? previous.slice(0, -1) : [...previous, current],
      next: undo ? [...next, current] : next.slice(0, -1),
    };
  }

  const { action } = edit;
  const updated = visualEditorReducer(current, action);
  if (updated === current) return history;
  if (action.type === "select" || action.type === "dismiss-dropped") {
    return { ...history, current: updated, last: null };
  }

  if (
    action.type === "saved" ||
    action.type === "discard" ||
    action.type === "mount" ||
    action.type === "unmount" ||
    current.order.some(
      id => updated.zones[id]?.initial !== current.zones[id]?.initial,
    )
  ) {
    return { ...initialHistory, current: updated };
  }

  const unchanged = (baseline: VisualEditorState) =>
    updated.order.every(id =>
      sameNodes(baseline.zones[id].nodes, updated.zones[id].nodes),
    );
  if (action.type === "move" && unchanged(current)) return history;
  const merge = sameGesture(history, edit);
  const start = previous.at(-1);
  // Dragging a divider back to where it started should leave no undo step.
  if (merge && start && unchanged(start)) {
    return {
      current: updated,
      last: null,
      next: [],
      previous: previous.slice(0, -1),
    };
  }

  return {
    current: updated,
    last: edit,
    next: [],
    previous: merge
      ? previous
      : [...previous.slice(1 - HISTORY_LIMIT), current],
  };
};
