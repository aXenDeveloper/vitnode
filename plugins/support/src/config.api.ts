import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { buildApiPlugin } from "@vitnode/api/lib/plugin";
import { and, eq } from "drizzle-orm";

import { ticketsModule } from "./api/tickets";
import { messages, tickets } from "./database/tickets";
import { manifest } from "./manifest.gen";
import { roleSettings, staffPermissions } from "./role-settings";

/** Register private ticket conversations and the role editor's Support section. */
export const supportApiPlugin = () =>
  buildApiPlugin({
    manifest,
    modules: [ticketsModule],
    permissionStaff: staffPermissions,
    roleSettings,
    personalData: definePersonalData({
      export: async ({ c, userId }) => ({
        tickets: await c
          .get("db")
          .select({
            id: tickets.id,
            subject: tickets.subject,
            status: tickets.status,
          })
          .from(tickets)
          .where(eq(tickets.ownerId, userId)),
        messages: await c
          .get("db")
          .select({ ticketId: messages.ticketId, body: messages.body })
          .from(messages)
          .where(
            and(eq(messages.authorId, userId), eq(messages.internal, false)),
          ),
      }),
      erase: async ({ tx, userId }) => {
        await tx.delete(tickets).where(eq(tickets.ownerId, userId));
        await tx
          .update(messages)
          .set({ authorId: null, body: "[deleted]" })
          .where(eq(messages.authorId, userId));
      },
    }),
  });

export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof supportApiPlugin>
>;
