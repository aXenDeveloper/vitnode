import { z } from "zod";

import { defineEvent } from "./builders";

const payload = z.object({
  actorId: z.number().int().positive(),
  invitationId: z.number().int().positive(),
  roleId: z.number().int().positive().nullable(),
});

/** After the invitation is stored. Delivery may still be pending. */
export const invitationCreatedEvent = defineEvent({
  name: "invitation.created",
  payload,
});
/** After an administrator withdraws an invitation. */
export const invitationRevokedEvent = defineEvent({
  name: "invitation.revoked",
  payload,
});
/** After the first successful claim for an account. */
export const invitationAcceptedEvent = defineEvent({
  name: "invitation.accepted",
  payload,
});
