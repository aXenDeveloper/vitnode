import type { ReactElement } from "react";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import type { ContentZoneOutletEntry } from "../blocks/edit-context";
import type { ContentEditorShellMode } from "../blocks/editor-shell";
import type { VisualEditorAdapter } from "./adapter/types";
import type {
  EditorPanelMode,
  EditorPreviewDevice,
  VisualEditorContextValue,
  VisualEditorSaveStatus,
} from "./context";

import { useEditWidgets } from "../blocks/edit-widgets-context";
import { EditorDndProvider } from "./dnd/provider";
import { VisualEditorProvider } from "./provider";
import { EditorMessages } from "./runtime/editor-messages";
import { LeaveConfirmDialog } from "./runtime/leave-confirm-dialog";
import { UnsavedChangesGuard } from "./runtime/unsaved-guard";
import { useEditorHistory } from "./runtime/use-editor-history";
import { useEditorInsert } from "./runtime/use-editor-insert";
import { useEditorPersist } from "./runtime/use-editor-persist";
import { useScreenDevice } from "./runtime/use-screen-device";
import { EditorSidebar } from "./sidebar/sidebar";
import { findNode, isVisualEditorDirty, unsafeZoneIds } from "./state/reducer";
import { EditableZone } from "./zones/editable-zone";

export interface EditorRootProps {
  adapter?: VisualEditorAdapter;
  /** Edit mode has ended and the sidebar is sliding out: the page is already public. */
  closing: boolean;
  onExit?: () => void;
  outlets: readonly ContentZoneOutletEntry[];
  preview: boolean;
  setPreview: (preview: boolean) => void;
}

const EditorShell = ({
  adapter,
  closing,
  onExit,
  outlets,
  preview,
  setPreview,
}: EditorRootProps): ReactElement => {
  const screenDevice = useScreenDevice();
  const [chosenDevice, setPreviewDevice] = useState<EditorPreviewDevice | null>(
    null,
  );
  const previewDevice = chosenDevice ?? screenDevice;
  const [saveStatus, setSaveStatus] = useState<VisualEditorSaveStatus>("idle");
  const [leaving, setLeaving] = useState(false);
  const { state, dispatch, canRedo, canUndo, undo, redo } = useEditorHistory(
    !closing && !preview && !leaving && saveStatus !== "saving",
  );
  const {
    arrivingNodeId,
    canInsertBlock,
    insertArea,
    insertBlock,
    insertTarget,
    setInsertTarget,
  } = useEditorInsert(state, dispatch);

  /**
   * The editor asks for the sidebar's room itself, not the seam that lazily
   * loads it: the chunk and messages take a moment on a first open, and the page
   * must not slide over before the sidebar is there.
   */
  const setShell = useEditWidgets()?.setShell;
  const shell: ContentEditorShellMode | null = closing
    ? null
    : preview
      ? "preview"
      : "editing";

  useEffect(() => {
    if (!setShell) return;

    setShell(shell);

    return () => {
      setShell(null);
    };
  }, [setShell, shell]);

  const selected = state.selected;
  const panel: EditorPanelMode =
    selected === null || findNode(state, selected) === null
      ? "blocks"
      : selected.kind === "area"
        ? "area"
        : "properties";
  const dirty = isVisualEditorDirty(state);
  const unsafe = useMemo(() => unsafeZoneIds(state), [state]);

  const setPanel = useCallback(() => {
    dispatch({ ref: null, type: "select" });
  }, [dispatch]);

  const persist = useEditorPersist({
    adapter,
    dispatch,
    setSaveStatus,
    state,
    unsafe,
  });

  const save = useCallback(() => {
    void persist();
  }, [persist]);

  const discard = useCallback(() => {
    dispatch({ type: "discard" });
    setSaveStatus("idle");
  }, [dispatch]);

  const exit = useCallback(() => {
    if (dirty) {
      setLeaving(true);

      return;
    }

    onExit?.();
  }, [dirty, onExit]);

  const editor = useMemo<VisualEditorContextValue>(
    () => ({
      arrivingNodeId,
      canInsertBlock,
      canRedo,
      canUndo,
      redo,
      undo,
      previewDevice,
      setPreviewDevice,
      dirty,
      discard,
      dispatch,
      exit,
      insertArea,
      insertBlock,
      insertTarget,
      panel,
      preview: preview || closing,
      save,
      saveStatus,
      setInsertTarget,
      setPanel,
      setPreview,
      state,
      unsafeZoneIds: unsafe,
    }),
    [
      arrivingNodeId,
      canInsertBlock,
      canRedo,
      canUndo,
      redo,
      undo,
      previewDevice,
      setPreviewDevice,
      closing,
      dirty,
      discard,
      dispatch,
      exit,
      insertArea,
      insertBlock,
      insertTarget,
      panel,
      preview,
      save,
      saveStatus,
      setInsertTarget,
      setPanel,
      setPreview,
      state,
      unsafe,
    ],
  );

  return (
    <VisualEditorProvider value={editor}>
      <EditorDndProvider>
        {outlets.map(outlet =>
          createPortal(
            <EditableZone mount={outlet.mount} />,
            outlet.node,
            outlet.mount.id,
          ),
        )}

        <EditorSidebar closing={closing} preview={preview} />
      </EditorDndProvider>

      {closing ? null : <UnsavedChangesGuard />}
      <LeaveConfirmDialog
        onConfirm={() => {
          setLeaving(false);
          onExit?.();
        }}
        onOpenChange={setLeaving}
        onSave={() => {
          void persist().then(saved => {
            if (!saved) return;

            setLeaving(false);
            onExit?.();
          });
        }}
        open={leaving}
        saveStatus={saveStatus}
      />
    </VisualEditorProvider>
  );
};

const EditorRoot = (props: EditorRootProps): ReactElement => (
  <EditorMessages>
    <EditorShell {...props} />
  </EditorMessages>
);

export default EditorRoot;
