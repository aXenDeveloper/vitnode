import { z } from "@hono/zod-openapi";
import { core_users as users } from "@vitnode/api/database/users";
import { isAccountHeld } from "@vitnode/api/lib/account-holds/auth-state";
import { lockContentAuthorStanding } from "@vitnode/api/lib/moderation/sanctions/load";
import { invalidateMemberRoles } from "@vitnode/api/models/role-grants";
import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  invitation_links as links,
  invitation_claims as claims,
} from "@/database/invitations";

import { buildRoute } from "./builders";
import { invitationAcceptedEvent } from "./event-definitions";
import { digestToken, matchesRecipient, statusOf, tokenInput } from "./policy";
import { assignSecondaryRole } from "./roles";

const result = z.object({ accepted: z.boolean() });

/** Serialize one account's claims, then serialize claim vs revoke and the last seat. */
export const claimRoute = (roleIds: readonly number[]) =>
  buildRoute({
    route: {
      method: "post",
      path: "/accept",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: tokenInput } },
        },
      },
      responses: {
        200: {
          description: "Accepted, including an idempotent retry",
          content: { "application/json": { schema: result } },
        },
        401: { description: "Sign in first" },
        403: { description: "Account or role not eligible" },
        404: { description: "Unavailable link or different recipient" },
        409: { description: "Already a member of this role" },
      },
    },
    handler: async c => {
      const user = c.get("user");
      if (!user) throw new HTTPException(401);
      const { token } = c.req.valid("json");
      const db = c.get("db");
      const hash = digestToken(token);
      const [candidate] = await db
        .select({ id: links.id })
        .from(links)
        .where(eq(links.tokenHash, hash));
      if (!candidate) throw new HTTPException(404);
      const outcome = await db.transaction(async tx => {
        const [member] = await tx
          .select({
            id: users.id,
            roleId: users.roleId,
            email: users.email,
            emailVerified: users.emailVerified,
          })
          .from(users)
          .where(eq(users.id, user.id))
          .for("update");
        if (!member || (await isAccountHeld(tx, user.id)))
          throw new HTTPException(403);
        const [receipt] = await tx
          .select({ id: claims.inviteId })
          .from(claims)
          .where(
            and(eq(claims.inviteId, candidate.id), eq(claims.userId, user.id)),
          );
        if (receipt) return null;
        if ((await lockContentAuthorStanding(tx, user.id)) === "refused")
          throw new HTTPException(403);
        const [link] = await tx
          .select()
          .from(links)
          .where(eq(links.id, candidate.id))
          .for("update");
        if (
          !link ||
          !matchesRecipient(
            token,
            link.emailHash,
            member,
            Boolean(c.get("core").email?.adapter),
          ) ||
          statusOf(link, new Date()) !== "open"
        )
          throw new HTTPException(404);

        if (link.roleId !== null)
          await assignSecondaryRole(tx, member, link.roleId, roleIds);
        // A role lock can wait across expiry. Roll back the grant as well.
        if (link.expiresAt <= new Date()) throw new HTTPException(404);
        await tx.insert(claims).values({ inviteId: link.id, userId: user.id });
        await tx
          .update(links)
          .set({ uses: link.uses + 1 })
          .where(eq(links.id, link.id));
        await c.get("audit").record(
          {
            area: "public",
            action: "invitation.accepted",
            target: { type: "invitation", id: link.id },
            metadata: { roleId: link.roleId },
          },
          { tx },
        );

        return { invitationId: link.id, roleId: link.roleId, actorId: user.id };
      });
      if (outcome) {
        if (outcome.roleId !== null) await invalidateMemberRoles(c, user.id);
        await c.get("events").emit(invitationAcceptedEvent, outcome);
      }
      return c.json({ accepted: true }, 200, {
        "Cache-Control": "private, no-store",
      });
    },
  });
