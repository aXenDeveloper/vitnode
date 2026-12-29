import type { ModerationRegistry } from "../moderation/registry";
import type { RegisteredAnnouncementPlacement } from "./placements";

import { ModerationRegistryError } from "../moderation/scopes";

/** Every placement family scoped announcements can target, on `c.get("core")`. */
export interface AnnouncementRegistry {
  placements: RegisteredAnnouncementPlacement[];
}

/**
 * Checks the placement families of every plugin: each id is unique and is a
 * registered moderation scope family, so moderator grants can be limited to
 * its resources.
 *
 * @throws {ModerationRegistryError} On a duplicate family or one with no
 * moderation scope.
 */
export const validateAnnouncementRegistry = ({
  moderation,
  placements,
}: {
  moderation: ModerationRegistry;
  placements: RegisteredAnnouncementPlacement[];
}): AnnouncementRegistry => {
  const seen = new Set<string>();
  const scopes = new Set(moderation.scopes.map(scope => scope.definition.id));
  for (const entry of placements) {
    const { id } = entry.definition;
    if (seen.has(id)) {
      throw new ModerationRegistryError(
        `Announcement placement "${id}" is registered twice.`,
      );
    }
    if (!scopes.has(id)) {
      throw new ModerationRegistryError(
        `Announcement placement "${id}" of ${entry.pluginId} has no moderation scope family with the same id.`,
      );
    }
    seen.add(id);
  }

  return { placements };
};
