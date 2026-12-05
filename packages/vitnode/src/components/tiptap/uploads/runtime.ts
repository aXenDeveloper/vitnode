import type {
  EditorUploadKind,
  EditorUploadResult,
} from "@vitnode/api/lib/shared/editor-uploads";

import React from "react";

export type EditorUploadRejection = "too_large" | "type" | "upload";

export interface EditorUploadRuntime {
  /** What this editor accepts for this session: never empty. */
  kinds: ReadonlySet<EditorUploadKind>;
  onReject: (
    rejection: EditorUploadRejection,
    file: File,
    detail?: string,
  ) => void;
  remote: boolean;
  upload: (file: File) => Promise<EditorUploadResult>;
}

export const EditorUploadRuntimeContext =
  React.createContext<EditorUploadRuntime | null>(null);

export const useEditorUploadRuntime = (): EditorUploadRuntime | null =>
  React.use(EditorUploadRuntimeContext);
