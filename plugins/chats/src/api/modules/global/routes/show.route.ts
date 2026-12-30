import { z } from "@hono/zod-openapi";
import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";

import { buildRoute } from "@/api/builders";
import { ensureGlobalConversation } from "@/api/lib/access";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { readConversation } from "@/api/lib/serialize";
import { loadChatsSettings } from "@/api/lib/settings";
import { requireViewer } from "@/api/lib/viewer";
import { zodConversation } from "@/contract/conversations";
import { roleSettings } from "@/role-settings";

export const showGlobalRoute = buildRoute({
  route: {
    method: "get",
    path: "/",
    description:
      "The site's one global chat, or `null` when it is off or the member's role cannot read it",
    responses: {
      ...REFUSALS,
      200: json(
        z.object({ conversation: zodConversation.nullable() }),
        "The global chat with the caller's private position in it",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const [settings, canRead] = await Promise.all([
      loadChatsSettings(db),
      getRoleSetting(c, roleSettings.global.read, viewer),
    ]);
    if (!settings.globalEnabled || !canRead) {
      return c.json({ conversation: null }, 200, PRIVATE);
    }
    const { id } = await ensureGlobalConversation(db);

    return c.json(
      { conversation: await readConversation(c, viewer, id) },
      200,
      PRIVATE,
    );
  },
});
