export const CONTENT_ROW_INLINE_ACTION_LIMIT = 3;

export const CONTENT_ROW_ACTION_IDS = [
  "preview",
  "schedule",
  "history",
  "activity",
  "delivery",
  "duplicate",
  "move",
  "visibility",
  "access",
  "delete",
] as const;

export type ContentRowActionId = (typeof CONTENT_ROW_ACTION_IDS)[number];

export const CONTENT_LIST_ACTION_IDS = [
  "duplicate",
  "move",
  "visibility",
  "access",
  "delete",
] as const satisfies readonly ContentRowActionId[];

export type ContentListActionId = (typeof CONTENT_LIST_ACTION_IDS)[number];

/** The editorial ones - everything the list itself does not implement. */
export type ContentEditorialActionId = Exclude<
  ContentRowActionId,
  ContentListActionId
>;

export const CONTENT_EDITORIAL_ACTION_IDS = CONTENT_ROW_ACTION_IDS.filter(
  (id): id is ContentEditorialActionId =>
    !(CONTENT_LIST_ACTION_IDS as readonly string[]).includes(id),
);

/** Whether an action needs a confirmation and a destructive button. */
export const isDestructiveContentRowAction = (
  id: ContentRowActionId,
): boolean => id === "delete";

export interface ContentRowActionInput {
  /** `definition.access.scope.enabled` - each record is an access scope. */
  access?: boolean;
  canCreate?: boolean;
  canDelete: boolean;
  canEdit?: boolean;
  canHide?: boolean;
  canMove?: boolean;
  canPublish: boolean;
  canView: boolean;
  /** `definition.delivery.enabled` - the canonical path and URL history. */
  delivery: boolean;
  duplication?: boolean;
  /** `definition.editorial.enabled` - revisions, and therefore history. */
  editorial: boolean;
  /** `definition.move.enabled` - filing a record under another container. */
  move?: boolean;
  /** `definition.editorial.preview.enabled` - signed draft links. */
  preview: boolean;

  renderable?: readonly ContentRowActionId[];
  /** `definition.editorial.scheduling.enabled` - publish/unpublish later. */
  scheduling: boolean;
  visibility?: boolean;
}

const gateOf = (
  id: ContentRowActionId,
  {
    canCreate = false,
    canDelete,
    canEdit = false,
    canHide = false,
    canMove = false,
    canPublish,
    canView,
  }: ContentRowActionInput,
): boolean => {
  switch (id) {
    case "access":
      return canEdit && canView;
    case "delete":
      return canDelete;
    case "duplicate":
      return canCreate && canView;
    case "move":
      return canMove && canView;
    case "schedule":
      return canPublish;
    case "visibility":
      return canHide;
    default:
      return canView;
  }
};

const featureOf = (
  id: ContentRowActionId,
  {
    access = false,
    delivery,
    duplication = false,
    editorial,
    move = false,
    preview,
    scheduling,
    visibility = false,
  }: ContentRowActionInput,
): boolean => {
  switch (id) {
    case "access":
      return access;
    // Every content type is audited, so every one has a history to show.
    case "activity":
    case "delete":
      return true;
    case "delivery":
      return delivery;
    case "duplicate":
      return duplication;
    case "history":
      return editorial;
    case "move":
      return move;
    case "preview":
      return preview;
    case "schedule":
      return scheduling;
    case "visibility":
      return visibility;
  }
};

/** The actions this row offers this administrator, in order. */
export const contentRowActionIds = (
  input: ContentRowActionInput,
): ContentRowActionId[] =>
  CONTENT_ROW_ACTION_IDS.filter(
    id =>
      (input.renderable ?? CONTENT_ROW_ACTION_IDS).includes(id) &&
      featureOf(id, input) &&
      gateOf(id, input),
  );

export const contentRowActionsAreInline = (count: number): boolean =>
  count > 0 && count <= CONTENT_ROW_INLINE_ACTION_LIMIT;

/** Actions kept as their own button beside the row's ⋯ menu. */
export const CONTENT_ROW_PINNED_ACTION_IDS = [
  "access",
] as const satisfies readonly ContentRowActionId[];

/**
 * Which of a row's actions render as buttons and which go in its ⋯ menu.
 * A pinned action (Access, on a type whose records are access scopes) stays a
 * button and sends every other action to the menu. Otherwise up to
 * {@link CONTENT_ROW_INLINE_ACTION_LIMIT} actions render inline, more all go
 * in the menu.
 */
export const contentRowActionLayout = <T extends ContentRowActionId>(
  ids: readonly T[],
): { inline: T[]; menu: T[] } => {
  const pinned = ids.filter(id =>
    (CONTENT_ROW_PINNED_ACTION_IDS as readonly string[]).includes(id),
  );
  if (pinned.length > 0) {
    const pinnedIds = new Set(pinned);

    return { inline: pinned, menu: ids.filter(id => !pinnedIds.has(id)) };
  }

  return contentRowActionsAreInline(ids.length)
    ? { inline: [...ids], menu: [] }
    : { inline: [], menu: [...ids] };
};
