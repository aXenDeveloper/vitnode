import type {
  ContentFieldMap,
  ContentMoveInput,
  ResolvedContentMoveConfig,
} from "./types";

import { ContentEngineError } from "./errors";

/**
 * Resolves `move` on a content type: the one field that files a record under
 * something - a `field.container()` (a forum) or a `field.relation()` to
 * another content type (a blog category). Moving rewrites that field and
 * the ones listed in `with`, so a relation that only follows its parent (`container: true`,
 * a comment under a topic) or points at its own type (`self`, a reply under a
 * reply) is not a place a record can be moved to.
 */
export const resolveMove = (
  id: string,
  // Checked at runtime: untyped callers can pass anything.
  move: unknown,
  fields: ContentFieldMap,
): ResolvedContentMoveConfig => {
  if (move === undefined || move === false) {
    return { enabled: false, field: null, multiple: false, with: [] };
  }

  if (
    typeof move !== "object" ||
    move === null ||
    Array.isArray(move) ||
    typeof (move as ContentMoveInput).field !== "string"
  ) {
    throw new ContentEngineError(
      'move is `{ field: "..." }`: the container or relation field a record is moved between.',
      { contentTypeId: id },
    );
  }

  const unknown = Object.keys(move).find(
    key => key !== "field" && key !== "with",
  );
  if (unknown !== undefined) {
    throw new ContentEngineError(
      `move.${unknown} is not an option. move accepts: field, with.`,
      { contentTypeId: id },
    );
  }

  const name = (move as ContentMoveInput).field;
  const descriptor = fields[name];
  if (!descriptor) {
    throw new ContentEngineError(
      `move.field "${name}" is not a field of this content type.`,
      { contentTypeId: id },
    );
  }

  const alongside = (move as ContentMoveInput).with ?? [];
  const missing = alongside.find(field => field === name || !fields[field]);
  if (missing !== undefined) {
    throw new ContentEngineError(
      `move.with "${missing}" is not another field of this content type.`,
      { contentTypeId: id },
    );
  }

  if (descriptor.kind === "container") {
    return { enabled: true, field: name, multiple: false, with: alongside };
  }

  if (descriptor.kind !== "relation") {
    throw new ContentEngineError(
      `move.field "${name}" is a "${descriptor.kind}" field. A record moves between containers or the records a relation points at - use a field.container() or a field.relation().`,
      { contentTypeId: id },
    );
  }

  if (descriptor.container || descriptor.self) {
    throw new ContentEngineError(
      `move.field "${name}" ${descriptor.self ? "points at this content type itself" : "follows its parent's container"}. Move the parent instead.`,
      { contentTypeId: id },
    );
  }

  if (descriptor.localized === true) {
    throw new ContentEngineError(
      `move.field "${name}" is localized. A record is filed in the same place in every language.`,
      { contentTypeId: id },
    );
  }

  return {
    enabled: true,
    field: name,
    multiple: descriptor.multiple,
    with: alongside,
  };
};
