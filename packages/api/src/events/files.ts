import { z } from "zod";

import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";
import { EDITOR_UPLOAD_KINDS } from "../lib/shared/editor-uploads";

const pluginId = manifest.id;

export const fileEditorUploadedEvent = defineEvent({
  pluginId,
  name: "file.editor.uploaded",
  payload: z.object({
    fileId: z.number().int(),
    kind: z.enum(EDITOR_UPLOAD_KINDS),
    userId: z.number().int(),
  }),
});

export const filesAltUpdatedEvent = defineEvent({
  pluginId,
  name: "files.alt.updated",
  payload: z.object({
    fileId: z.number().int(),
    languageCodes: z.array(z.string()),
    origin: z.enum(["ai", "human"]),
  }),
});

/** A library change. Never emits names, keys, URLs or document bodies. */
export const mediaChangedEvent = defineEvent({
  pluginId,
  name: "files.media.changed",
  payload: z.object({
    action: z.enum([
      "createFolder",
      "rename",
      "move",
      "favorite",
      "tags",
      "duplicate",
      "trash",
      "restore",
      "purge",
      "transfer",
      "revert",
      "upload",
      "replace",
    ]),
    folder: z.boolean(),
    ids: z.array(z.number().int().positive()).min(1).max(100),
    userId: z.number().int().positive(),
  }),
});

/** Every file event core defines. */
export const fileEventDefinitions = [
  fileEditorUploadedEvent,
  filesAltUpdatedEvent,
  mediaChangedEvent,
];
