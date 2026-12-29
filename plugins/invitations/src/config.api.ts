import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { defineAuditActions } from "@vitnode/api/lib/audit/actions";
import { definePersonalData } from "@vitnode/api/lib/personal-data";
import { buildApiPlugin } from "@vitnode/api/lib/plugin";
import { eq } from "drizzle-orm";

import { adminModule } from "@/api/admin";
import { buildModule } from "@/api/builders";
import { claimRoute } from "@/api/claim";
import {
  invitationAcceptedEvent,
  invitationCreatedEvent,
  invitationRevokedEvent,
} from "@/api/event-definitions";
import { invitation_claims as claims } from "@/database/invitations";
import { manifest } from "@/manifest.gen";
import { staffPermissions } from "@/staff-permissions";

/** What an invitation can grant in addition to the normal sign-up flow. */
export interface InvitationOptions {
  /** IDs of secondary roles that invitation managers may offer. Empty by default. Never include staff or protected roles. */
  grantableRoleIds?: readonly number[];
}

/**
 * Register the AdminCP endpoints and the member claim route.
 * @example
 * ```ts
 * const plugin = invitationsApiPlugin({grantableRoleIds:[7]});
 * ```
 */
export const invitationsApiPlugin = ({
  grantableRoleIds = [],
}: InvitationOptions = {}) => {
  const allowed = [...new Set(grantableRoleIds)];
  if (
    allowed.length > 100 ||
    allowed.some(id => !Number.isSafeInteger(id) || id < 1 || id > 2147483647)
  ) {
    throw new Error("Specify up to 100 positive invitation role IDs.");
  }
  return buildApiPlugin({
    manifest,
    modules: [
      adminModule(allowed),
      buildModule({ name: "invitations", routes: [claimRoute(allowed)] }),
    ],
    permissionStaff: staffPermissions,
    eventDefinitions: [
      invitationAcceptedEvent,
      invitationCreatedEvent,
      invitationRevokedEvent,
    ],
    auditActions: defineAuditActions([
      { action: "invitation.created", targetType: "invitation" },
      { action: "invitation.accepted", targetType: "invitation" },
      { action: "invitation.revoked", targetType: "invitation" },
    ]),
    personalData: definePersonalData({
      export: async ({ c, userId }) => ({
        invitations: await c
          .get("db")
          .select({ inviteId: claims.inviteId, acceptedAt: claims.acceptedAt })
          .from(claims)
          .where(eq(claims.userId, userId)),
      }),
      erase: async ({ tx, userId }) => {
        await tx.delete(claims).where(eq(claims.userId, userId));
      },
    }),
  });
};

/** Typed endpoint contract used by generated registries. */
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof invitationsApiPlugin>
>;
