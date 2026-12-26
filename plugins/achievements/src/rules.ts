import type { EventListenerOptions } from "@vitnode/api/lib/events";
import type { z } from "zod";

import {
  reactionAddedEvent,
  reputationChangedEvent,
} from "@vitnode/api/events/reactions";
import { userAvatarUpdatedEvent } from "@vitnode/api/events/users";
import { buildEventListener } from "@vitnode/api/lib/events";

import type { Badge } from "./contract";

import { recordAction } from "./api/progress";
import { definitionSchema } from "./contract";

interface Credit {
  key: string;
  userId: number;
}

/**
 * Attach a badge to a typed VitNode event. Use a permanent namespaced id,
 * localized title and description (English required), and a goal of 1–100.
 * Return null for ineligible events, otherwise a member id and a stable,
 * non-sensitive action key up to 256 characters. Replays count only once.
 *
 * @example
 * defineAchievement({id:"courses.graduate", icon:"medal", goal:1,
 *   title:{en:"Graduate"}, description:{en:"Finish a course."},
 *   event: courseCompletedEvent,
 *   credit: ({userId, courseId}) => ({userId, key: String(courseId)})})
 */
export const defineAchievement = <Schema extends z.ZodType>(
  options: Badge & {
    event: EventListenerOptions<Schema>["event"];
    credit: (payload: z.output<Schema>) => Credit | null;
  },
) => {
  const definition = definitionSchema.parse(options);
  return {
    definition,
    listener: buildEventListener({
      event: options.event,
      name: "award-" + definition.id.replaceAll(".", "-"),
      handler: async (c, payload) => {
        const credit = options.credit(payload);
        if (credit) await recordAction(c, definition, credit);
      },
    }),
  };
};

/** One server registration shared by the event listener and the AdminCP catalog. */
export type AchievementRule = ReturnType<typeof defineAchievement>;

export const builtInRules = [
  defineAchievement({
    id: "core.avatar",
    icon: "medal",
    goal: 1,
    title: { en: "A face to the name", pl: "Twarz za nickiem" },
    description: {
      en: "Upload a profile picture.",
      pl: "Dodaj zdjęcie profilowe.",
    },
    event: userAvatarUpdatedEvent,
    credit: ({ userId, fileId }) =>
      fileId === null ? null : { userId, key: String(fileId) },
  }),
  defineAchievement({
    id: "core.appreciation",
    icon: "heart",
    goal: 5,
    title: { en: "Cheerleader", pl: "Kibic" },
    description: {
      en: "React positively to 5 different contributions by other members.",
      pl: "Oceń pozytywnie 5 różnych treści innych osób.",
    },
    event: reactionAddedEvent,
    credit: ({
      userId,
      points,
      targetAuthorId,
      pluginId,
      targetType,
      targetId,
    }) =>
      points > 0 && targetAuthorId !== null && targetAuthorId !== userId
        ? { userId, key: JSON.stringify([pluginId, targetType, targetId]) }
        : null,
  }),
  defineAchievement({
    id: "core.reputation",
    icon: "star",
    goal: 1,
    title: { en: "Rising star", pl: "Wschodząca gwiazda" },
    description: {
      en: "Reach 25 reputation points.",
      pl: "Zdobądź 25 punktów reputacji.",
    },
    event: reputationChangedEvent,
    credit: ({ userId, total }) => (total >= 25 ? { userId, key: "25" } : null),
  }),
];

/** Refuse ambiguous ownership at startup instead of combining two plugins' progress. */
export const collectRules = (extra: readonly AchievementRule[]) => {
  const rules = [...builtInRules, ...extra];
  const ids = new Set<string>();
  for (const { definition, listener } of rules) {
    if (ids.has(listener.name))
      throw new Error("Duplicate achievement: " + definition.id);
    ids.add(listener.name);
  }
  return rules;
};
