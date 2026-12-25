import type {
  AnyBlockInstance,
  BlockAllowedSpec,
  BlockAreaInstance,
  BlockAreaLayout,
  BlockRegistry,
  ContentNode,
} from "../../blocks/types";

export type EditorNodeKind = "area" | "block";

export interface EditorNodeRef {
  areaId: null | string;
  kind: EditorNodeKind;
  nodeId: string;
  zoneId: string;
}

export interface EditorContainerRef {
  areaId: null | string;
  zoneId: string;
}

export interface EditorNodeFound {
  container: EditorContainerRef;
  index: number;
  node: ContentNode;
}

export interface TargetCapabilities {
  allows: (type: string) => boolean;
  known: boolean;
  registers: (type: string) => boolean;
}

export interface EditorZoneInvalidEntry {
  index: number;
  value: unknown;
}

export interface EditorZoneMount {
  allowedBlocks: BlockAllowedSpec | undefined;
  id: string;
  invalid: readonly EditorZoneInvalidEntry[];
  max: number | undefined;
  min: number | undefined;
  nodes: readonly ContentNode[];
  registry: BlockRegistry | undefined;
}

export interface EditorZoneState {
  allowedBlocks: BlockAllowedSpec | undefined;
  id: string;
  initial: readonly ContentNode[];
  initialInvalid: readonly EditorZoneInvalidEntry[];
  invalid: readonly EditorZoneInvalidEntry[];
  max: number | undefined;
  min: number | undefined;
  nodes: readonly ContentNode[];
  pendingIncoming?: {
    invalid: readonly EditorZoneInvalidEntry[];
    nodes: readonly ContentNode[];
  };
  registry: BlockRegistry | undefined;
  superseded: readonly (readonly ContentNode[])[];
}

export interface VisualEditorState {
  droppedZoneIds: readonly string[];
  order: readonly string[];
  selected: EditorNodeRef | null;
  zones: Readonly<Record<string, EditorZoneState>>;
}

export type VisualEditorSnapshot = Readonly<
  Record<string, readonly ContentNode[]>
>;

export type VisualEditorInvalidSnapshot = Readonly<
  Record<string, readonly EditorZoneInvalidEntry[]>
>;

export type VisualEditorAction =
  | {
      area: BlockAreaInstance;
      index: number;
      type: "insert-area";
      zoneId: string;
    }
  | {
      canonical: undefined | VisualEditorSnapshot;
      invalid: VisualEditorInvalidSnapshot;
      snapshot: VisualEditorSnapshot;
      type: "saved";
    }
  | {
      container: EditorContainerRef;
      index: number;
      instance: AnyBlockInstance;
      type: "insert";
    }
  | {
      data: Record<string, unknown>;
      ref: EditorNodeRef;
      remove?: readonly string[];
      type: "update";
    }
  | {
      from: EditorContainerRef;
      nodeId: string;
      to: EditorContainerRef;
      toIndex: number;
      type: "move";
    }
  | { index: number; type: "remove-invalid"; zoneId: string }
  | { layout: BlockAreaLayout; ref: EditorNodeRef; type: "update-area-layout" }
  | { ref: EditorNodeRef; type: "duplicate" }
  | { ref: EditorNodeRef; type: "toggle-lock" }
  | { ref: EditorNodeRef; type: "remove" }
  | { ref: EditorNodeRef; type: "set-variant"; variant: string | undefined }
  | { ref: EditorNodeRef; type: "unwrap-area" }
  | { ref: EditorNodeRef | null; type: "select" }
  | { type: "discard" }
  | { type: "dismiss-dropped" }
  | { type: "mount"; zone: EditorZoneMount }
  | { type: "unmount"; zoneId: string };
