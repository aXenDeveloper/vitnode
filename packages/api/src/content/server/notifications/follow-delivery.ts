import type { Context } from "hono";

import type { NotificationEmailMode } from "../../../lib/notifications/types";
import type { EnvVitNode } from "../../../middlewares/global.middleware";

import { MEMBER_FOLLOW_CONTEXT_TYPE } from "../../../lib/member-follows/limits";
import {
  isNotificationEmailAvailable,
  isNotificationInAppAvailable,
} from "../../../lib/notifications/preferences";
import { NOTIFICATION_EMAIL_MODES } from "../../../lib/notifications/types";
import {
  isEmailConfigured,
  loadNotificationSettings,
} from "../../../models/notifications/shared";
import { contentNotificationRegistryOf } from "./intents";

/** The delivery choices a follow of a record can use on this installation. */
export interface ContentFollowAvailability {
  emailModes: NotificationEmailMode[];
  inApp: boolean;
}

/**
 * What a follow of `contentTypeId` - a content type or a container collection
 * - can deliver right now: in-app and email when a rule that notifies its
 * followers allows them (`threadReply` with `rootFollowers` for a root type,
 * `containerPublication` for a container collection, `authorPublication` for
 * `MEMBER_FOLLOW_CONTEXT_TYPE`, a follow of a member), as the AdminCP and the
 * email adapter decide. A saved choice outside this stays saved - it is shown
 * as unavailable, not rewritten. Server-only.
 */
export const contentFollowAvailability = async (
  c: Context,
  contentTypeId: string,
): Promise<ContentFollowAvailability> => {
  const types = (contentNotificationRegistryOf(c)?.list ?? []).flatMap(
    ({ config, rule }) =>
      (rule.kind === "threadReply" &&
        rule.rootFollowers &&
        config.root?.id === contentTypeId) ||
      (rule.kind === "containerPublication" &&
        rule.containerDefinitionId === contentTypeId) ||
      (rule.kind === "authorPublication" &&
        contentTypeId === MEMBER_FOLLOW_CONTEXT_TYPE)
        ? [rule.type]
        : [],
  );
  if (types.length === 0) return { emailModes: ["none"], inApp: false };

  const env = c as Context<EnvVitNode>;
  const settings = await loadNotificationSettings(env.get("db"));
  const emailConfigured = isEmailConfigured(env);
  const usable = types.filter(
    definition => settings.policies.get(definition.id)?.enabled !== false,
  );

  return {
    emailModes: usable.some(definition =>
      isNotificationEmailAvailable({
        definition,
        emailConfigured,
        policy: settings.policies.get(definition.id),
      }),
    )
      ? [...NOTIFICATION_EMAIL_MODES]
      : ["none"],
    inApp: usable.some(definition =>
      isNotificationInAppAvailable({
        definition,
        policy: settings.policies.get(definition.id),
      }),
    ),
  };
};
