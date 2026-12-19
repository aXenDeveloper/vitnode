import type { ContentContainerErrorCode } from "./types";

import { ContentEngineError } from "../errors";

const MESSAGES: Record<ContentContainerErrorCode, string> = {
  cycle: "A container cannot be moved inside itself or one of its descendants.",
  definitionMismatch:
    "The container belongs to a different container collection.",
  hasChildren:
    "The container still has child containers. Move or delete them first.",
  hasContent:
    "The container still holds content. Move or delete that content first.",
  hasTrashedContent:
    "Content filed in this container is in the Recycle Bin. Restore and move it, or purge it, before deleting the container.",
  invalidIcon:
    "The icon is not an emoji, a Phosphor icon or an image uploaded for this collection.",
  invalidInput: "The request does not describe a valid container.",
  invalidLocale: "The translation names a language this install does not have.",
  invalidMetadata: "The container's values do not match its definition.",
  invalidPolicy:
    "The publishing policy does not match what this collection supports.",
  invalidPosition: "The position is outside the list of siblings.",
  invalidTarget:
    "Content can only move to another container of the same collection.",
  limitReached: "This collection already holds as many containers as it can.",
  maxDepth: "The container would be nested deeper than this collection allows.",
  notFound: "The container does not exist.",
  parentNotFound: "The parent container does not exist.",
  slugEmpty: "The slug has no letters or digits left once it is normalised.",
  slugTaken: "Another container in this collection already uses that slug.",
};

const STATUS: Record<ContentContainerErrorCode, 400 | 404 | 409> = {
  cycle: 400,
  definitionMismatch: 400,
  hasChildren: 409,
  hasContent: 409,
  hasTrashedContent: 409,
  invalidIcon: 400,
  invalidInput: 400,
  invalidLocale: 400,
  invalidMetadata: 400,
  invalidPolicy: 400,
  invalidPosition: 400,
  invalidTarget: 400,
  limitReached: 409,
  maxDepth: 400,
  notFound: 404,
  parentNotFound: 400,
  slugEmpty: 400,
  slugTaken: 409,
};

export class ContentContainerError extends ContentEngineError {
  constructor({
    code,
    definitionId,
    message,
  }: {
    code: ContentContainerErrorCode;
    definitionId: string;
    message?: string;
  }) {
    const detail = message ?? MESSAGES[code];
    super(detail, { contentTypeId: definitionId });

    this.name = "ContentContainerError";
    this.code = code;
    this.detail = detail;
    this.status = STATUS[code];
  }

  readonly code: ContentContainerErrorCode;
  readonly detail: string;
  readonly status: 400 | 404 | 409;
}
