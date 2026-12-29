import { z } from "zod";

import { defineEvent } from "@/lib/event-definition";
import { manifest } from "@/manifest";

/** A member gave a plugin access to their account, or took it away. No provider account data or credentials. */
export const integrationAccessChangedEvent = defineEvent({
  pluginId: manifest.id,
  name: "integration.access.changed",
  payload: z.object({
    action: z.enum(["granted", "revoked"]),
    plugin: z.string(),
    provider: z.string(),
    permission: z.string(),
    userId: z.number().int(),
  }),
});
