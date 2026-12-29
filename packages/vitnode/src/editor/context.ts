import { createContext, use } from "react";

import type { VisualEditorAction, VisualEditorState } from "./state/types";

export type EditorPanelMode = "area" | "blocks" | "properties";

export interface EditorInsertTarget {
  areaId: null | string;
  index: number;
  zoneId: string;
}

export interface EditorInsertRequest {
  areaId?: null | string;
  index?: number;
  type: string;
  zoneId?: string;
}

export interface EditorInsertAreaRequest {
  index?: number;
  zoneId?: string;
}

export type VisualEditorSaveStatus = "error" | "idle" | "saved" | "saving";

export type EditorPreviewDevice = "desktop" | "phone" | "tablet";

export interface VisualEditorContextValue {
  /** Whether another draft edit can be reapplied. */
  canRedo: boolean;
  /** Whether the most recent draft edit can be reverted. */
  canUndo: boolean;
  /** Simulated container size of every widget zone in preview. */
  previewDevice: EditorPreviewDevice;
  /** Reapply an undone edit. Saving or discarding clears draft history. */
  redo: () => void;
  /** Change preview width without altering the layout. */
  setPreviewDevice: (device: EditorPreviewDevice) => void;
  /** Restore the draft before its last edit. */
  undo: () => void;
  arrivingNodeId: null | string;
  canInsertBlock: (type: string) => boolean;
  dirty: boolean;
  discard: () => void;
  dispatch: (action: VisualEditorAction) => void;
  exit: () => void;
  insertArea: (request?: EditorInsertAreaRequest) => void;
  insertBlock: (request: EditorInsertRequest) => void;
  insertTarget: EditorInsertTarget | null;
  panel: EditorPanelMode;
  preview: boolean;
  save: () => void;
  saveStatus: VisualEditorSaveStatus;
  setInsertTarget: (target: EditorInsertTarget | null) => void;
  setPanel: () => void;
  setPreview: (preview: boolean) => void;
  state: VisualEditorState;
  unsafeZoneIds: readonly string[];
}

export const VisualEditorContext =
  createContext<null | VisualEditorContextValue>(null);

/**
 * The stable half of the editor: dispatchers that never change identity. A
 * component that only acts on the editor reads this one, so a keystroke in the
 * properties panel does not re-render every block on the page.
 */
export interface VisualEditorActions {
  dispatch: VisualEditorContextValue["dispatch"];
  setInsertTarget: VisualEditorContextValue["setInsertTarget"];
  setPanel: VisualEditorContextValue["setPanel"];
}

export const VisualEditorActionsContext =
  createContext<null | VisualEditorActions>(null);

export const VisualEditorPreviewContext = createContext<boolean | null>(null);

const OUTSIDE_RUNTIME =
  "A visual editor component was rendered outside `<ContentEditorRuntime enabled />`. Editor UI only exists while edit mode is on - render it from inside the editor runtime, never from a public page.";

export const useVisualEditor = (): VisualEditorContextValue => {
  const value = use(VisualEditorContext);
  if (!value) throw new Error(OUTSIDE_RUNTIME);

  return value;
};

export const useVisualEditorActions = (): VisualEditorActions => {
  const value = use(VisualEditorActionsContext);
  if (!value) throw new Error(OUTSIDE_RUNTIME);

  return value;
};

export const useVisualEditorPreview = (): boolean => {
  const value = use(VisualEditorPreviewContext);
  if (value === null) throw new Error(OUTSIDE_RUNTIME);

  return value;
};
