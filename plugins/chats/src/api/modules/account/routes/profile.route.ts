import { z } from "@hono/zod-openapi";

import type { ChatsPreferences } from "@/contract/settings";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { loadViewerProfile, updatePreferences } from "@/api/lib/profile";
import { requireViewer } from "@/api/lib/viewer";
import { zodChatsPreferences, zodViewerProfile } from "@/contract/settings";

export const profileRoute = buildRoute({
  route: {
    method: "get",
    path: "/profile",
    description: "The caller's chats settings, limits and the site's switches",
    responses: { ...REFUSALS, 200: json(zodViewerProfile, "The profile") },
  },
  handler: async c =>
    c.json(await loadViewerProfile(c, await requireViewer(c)), 200, PRIVATE),
});

/**
 * Some of the choices. Checked without filling in defaults: a choice that was
 * not sent stays as it is.
 */
const zodPreferencesChange = z
  .record(z.string(), z.unknown())
  .superRefine((value, context) => {
    for (const [key, choice] of Object.entries(value)) {
      const schema = Object.hasOwn(zodChatsPreferences.shape, key)
        ? zodChatsPreferences.shape[key as keyof ChatsPreferences]
        : null;
      if (choice === undefined || !schema?.safeParse(choice).success) {
        context.addIssue({
          code: "custom",
          message: "Not a value of this setting",
          path: [key],
        });
      }
    }
  });

export const updatePreferencesRoute = buildRoute({
  route: {
    method: "patch",
    path: "/preferences",
    description: "Change some of the caller's chats settings",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodPreferencesChange } },
      },
    },
    responses: {
      ...REFUSALS,
      200: json(zodViewerProfile, "The profile after the change"),
    },
  },
  handler: async c =>
    c.json(
      await updatePreferences(
        c,
        await requireViewer(c),
        c.req.valid("json") as Partial<ChatsPreferences>,
      ),
      200,
      PRIVATE,
    ),
});
