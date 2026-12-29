import type {
  EditorUploadKind,
  EditorUploadResult,
} from "@vitnode/api/lib/shared/editor-uploads";

import React from "react";

export type EditorUploadRejection =
  | "storage_full"
  | "too_large"
  | "type"
  | "upload";

export interface EditorUploadRuntime {
  admin?: boolean;
  contentTypeId?: string;
  /** What this editor accepts for this session: never empty. */
  kinds: ReadonlySet<EditorUploadKind>;
  onReject: (
    rejection: EditorUploadRejection,
    file: File,
    options?: {
      /** Shown after the message, such as the server's own reason. */
      detail?: string;
      /** With `too_large`: the limit that refused it, when not the kind's own. */
      maxBytes?: number;
    },
  ) => void;
  remote: boolean;
  upload: (file: File) => Promise<EditorUploadResult>;
}

export const EditorUploadRuntimeContext =
  React.createContext<EditorUploadRuntime | null>(null);

export const useEditorUploadRuntime = (): EditorUploadRuntime | null =>
  React.use(EditorUploadRuntimeContext);
