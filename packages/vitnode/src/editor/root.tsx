import type { ReactElement } from "react";

import { createAreaInstance } from "@vitnode/api/blocks/area";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { ContentZoneOutletEntry } from "../blocks/edit-context";
import type { ContentEditorShellMode } from "../blocks/editor-shell";
import type { VisualEditorAdapter } from "./adapter/types";
import type {
  EditorInsertAreaRequest,
  EditorInsertRequest,
  EditorInsertTarget,
  EditorPanelMode,
  EditorPreviewDevice,
  VisualEditorContextValue,
  VisualEditorSaveStatus,
} from "./context";
import type { EditorContainerRef, VisualEditorSnapshot } from "./state/types";

import { useEditWidgets } from "../blocks/edit-widgets-context";
import { isBlockAllowed } from "../blocks/registry";
import { isSaveConflict, saveRefusalOf } from "./adapter/refusal";
import { buildInvalidSnapshot, buildSaveInput } from "./adapter/save-input";
import { EditorDndProvider } from "./dnd/provider";
import { createBlockInstanceFor } from "./instance/defaults";
import { VisualEditorProvider } from "./provider";
import { EditorMessages } from "./runtime/editor-messages";
import { LeaveConfirmDialog } from "./runtime/leave-confirm-dialog";
import { UnsavedChangesGuard } from "./runtime/unsaved-guard";
import { useEditorHistory } from "./runtime/use-editor-history";
import { EditorSidebar } from "./sidebar/sidebar";
import { refusesRootNode } from "./state/bounds";
import { zoneRegistry } from "./state/capabilities";
import {
  containerAcceptsBlock,
  containerNodes,
  findNode,
  isVisualEditorDirty,
  unsafeZoneIds,
} from "./state/reducer";
import { EditableZone } from "./zones/editable-zone";
import { revealArrivedNode } from "./zones/reveal-arrival";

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
  const t = useTranslations("core.editor");
  const [previewDevice, setPreviewDevice] = useState<EditorPreviewDevice>(
    () => {
      if (typeof window === "undefined") return "desktop";
      if (window.matchMedia("(width < 48rem)").matches) return "phone";
      return window.matchMedia("(width < 64rem)").matches
        ? "tablet"
        : "desktop";
    },
  );
  const [insertTarget, setInsertTarget] = useState<EditorInsertTarget | null>(
    null,
  );
  const [saveStatus, setSaveStatus] = useState<VisualEditorSaveStatus>("idle");
  const [leaving, setLeaving] = useState(false);
  const { state, dispatch, canRedo, canUndo, undo, redo } = useEditorHistory(
    !closing && !preview && !leaving && saveStatus !== "saving",
  );
  const [arrivingNodeId, setArrivingNodeId] = useState<null | string>(null);

  const arrive = useCallback((nodeId: string) => {
    setArrivingNodeId(nodeId);
    revealArrivedNode(nodeId);
  }, []);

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

  if (
    insertTarget !== null &&
    (!(insertTarget.zoneId in state.zones) ||
      containerNodes(state, insertTarget) === null ||
      !containerAcceptsBlock(state, insertTarget))
  ) {
    setInsertTarget(null);
  }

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

  const persist = useCallback(async (): Promise<boolean> => {
    if (!adapter) {
      toast.error(t("no_adapter.title"), {
        description: t("no_adapter.desc"),
      });

      return false;
    }

    if (unsafe.length > 0) {
      toast.error(t("unsafe.title"), { description: t("unsafe.desc") });

      return false;
    }

    const input = buildSaveInput(state);
    const invalid = buildInvalidSnapshot(state);
    setSaveStatus("saving");

    let canonical: undefined | VisualEditorSnapshot;

    try {
      canonical = (await adapter.save(input))?.zones;
    } catch (cause) {
      const refusal = saveRefusalOf(cause);
      const conflict = isSaveConflict(cause);

      setSaveStatus("error");
      toast.error(
        conflict
          ? t("save_conflict.title")
          : refusal === undefined
            ? t("save_error.title")
            : t("save_refused.title"),
        {
          description: conflict
            ? t("save_conflict.desc")
            : (refusal ?? t("save_error.desc")),
        },
      );

      return false;
    }

    dispatch({ canonical, invalid, snapshot: input.zones, type: "saved" });
    setSaveStatus("saved");
    toast.success(t("saved_toast.title"), {
      description: t("saved_toast.desc"),
    });

    return true;
  }, [adapter, dispatch, state, t, unsafe]);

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

  const zoneAccepts = useCallback(
    (candidate: string, type: string): boolean => {
      const zone = state.zones[candidate];
      if (!zone) return false;
      if (!containerAcceptsBlock(state, { areaId: null, zoneId: candidate })) {
        return false;
      }

      if (!zoneRegistry(zone)?.has(type)) return false;

      return (
        zone.allowedBlocks === undefined ||
        isBlockAllowed(zone.allowedBlocks, type)
      );
    },
    [state],
  );

  const canInsertBlock = useCallback(
    (type: string): boolean =>
      insertTarget === null
        ? state.order.some(candidate => zoneAccepts(candidate, type))
        : zoneAccepts(insertTarget.zoneId, type) &&
          containerAcceptsBlock(state, insertTarget),
    [insertTarget, state, zoneAccepts],
  );

  const insertBlock = useCallback(
    (request: EditorInsertRequest) => {
      const accepts = (candidate: string): boolean =>
        zoneAccepts(candidate, request.type);

      const zoneId =
        request.zoneId ?? insertTarget?.zoneId ?? state.order.find(accepts);
      if (zoneId === undefined || !accepts(zoneId)) return;

      const entry = zoneRegistry(state.zones[zoneId])?.get(request.type);
      if (!entry) return;

      const pending = insertTarget?.zoneId === zoneId ? insertTarget : null;
      const areaId =
        request.areaId === undefined
          ? (pending?.areaId ?? null)
          : request.areaId;
      const container: EditorContainerRef = { areaId, zoneId };
      const nodes = containerNodes(state, container);
      if (nodes === null || !containerAcceptsBlock(state, container)) return;

      const instance = createBlockInstanceFor(entry);

      dispatch({
        container,
        index: request.index ?? pending?.index ?? nodes.length,
        instance,
        type: "insert",
      });
      dispatch({
        ref: { areaId, kind: "block", nodeId: instance.id, zoneId },
        type: "select",
      });
      arrive(instance.id);
      setInsertTarget(null);
    },
    [arrive, dispatch, insertTarget, state, zoneAccepts],
  );

  const insertArea = useCallback(
    (request: EditorInsertAreaRequest = {}) => {
      const zoneId = request.zoneId ?? insertTarget?.zoneId ?? state.order[0];
      const zone = zoneId === undefined ? undefined : state.zones[zoneId];
      if (zoneId === undefined || !zone) return;

      const pending = insertTarget?.zoneId === zoneId ? insertTarget : null;
      if (pending !== null && pending.areaId !== null) return;
      if (refusesRootNode(zone)) return;

      const area = createAreaInstance();

      dispatch({
        area,
        index: request.index ?? pending?.index ?? zone.nodes.length,
        type: "insert-area",
        zoneId,
      });
      dispatch({
        ref: { areaId: null, kind: "area", nodeId: area.id, zoneId },
        type: "select",
      });
      arrive(area.id);
      setInsertTarget(null);
    },
    [arrive, dispatch, insertTarget, state.order, state.zones],
  );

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
