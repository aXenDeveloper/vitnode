import { z } from "zod";

import { SSO_PROFILE_FIELDS } from "@/lib/shared/sso-profile";
import { manifest } from "@/manifest";

import { defineEvent } from "../lib/event-definition";

const pluginId = manifest.id;

export const userCreatedEvent = defineEvent({
  pluginId,
  name: "user.created",
  payload: z.object({
    email: z.string(),
    emailVerified: z.boolean(),
    name: z.string(),
    userId: z.number().int(),
  }),
});

/**
 * An account was erased, after its row and every plugin's `personalData.erase`
 * committed. `email` is the address it had, for cleaning up systems outside
 * the database (a newsletter provider, a search index) - never store it.
 */
export const userDeletedEvent = defineEvent({
  pluginId,
  name: "user.deleted",
  payload: z.object({ email: z.string(), userId: z.number().int() }),
});

/** A deletion request was opened; the account is erased at `scheduledAt`. */
export const userDeletionRequestedEvent = defineEvent({
  pluginId,
  name: "user.deletion.requested",
  payload: z.object({
    scheduledAt: z.string(),
    source: z.enum(["user", "admin"]),
    userId: z.number().int(),
  }),
});

/** A pending deletion request was cancelled; the account stays. */
export const userDeletionCancelledEvent = defineEvent({
  pluginId,
  name: "user.deletion.cancelled",
  payload: z.object({ userId: z.number().int() }),
});

export const userUpdatedEvent = defineEvent({
  pluginId,
  name: "user.updated",
  payload: z.object({
    email: z.string(),
    name: z.string(),
    userId: z.number().int(),
  }),
});

export const userEmailVerifiedEvent = defineEvent({
  pluginId,
  name: "user.email.verified",
  payload: z.object({ email: z.string(), userId: z.number().int() }),
});

export const userPasswordUpdatedEvent = defineEvent({
  pluginId,
  name: "user.password.updated",
  payload: z.object({ userId: z.number().int() }),
});

export const userAvatarUpdatedEvent = defineEvent({
  pluginId,
  name: "user.avatar.updated",
  payload: z.object({
    fileId: z.number().int().nullable(),
    userId: z.number().int(),
  }),
});

export const userCoverUpdatedEvent = defineEvent({
  pluginId,
  name: "user.cover.updated",
  payload: z.object({
    fileId: z.number().int().nullable(),
    userId: z.number().int(),
  }),
});

export const userSessionsRevokedEvent = defineEvent({
  pluginId,
  name: "user.sessions.revoked",
  payload: z.object({
    deviceId: z.number().int().nullable(),
    sessions: z.number().int(),
    userId: z.number().int(),
  }),
});

export const userPasskeyCreatedEvent = defineEvent({
  pluginId,
  name: "user.passkey.created",
  payload: z.object({
    passkeyId: z.number().int(),
    userId: z.number().int(),
  }),
});

export const userPasskeyUpdatedEvent = defineEvent({
  pluginId,
  name: "user.passkey.updated",
  payload: z.object({
    name: z.string(),
    passkeyId: z.number().int(),
    userId: z.number().int(),
  }),
});

export const userPasskeyDeletedEvent = defineEvent({
  pluginId,
  name: "user.passkey.deleted",
  payload: z.object({
    passkeyId: z.number().int(),
    userId: z.number().int(),
  }),
});

export const userSsoLinkedEvent = defineEvent({
  pluginId,
  name: "user.sso.linked",
  payload: z.object({
    email: z.string(),
    providerId: z.string(),
    userId: z.number().int(),
  }),
});

export const userSsoUnlinkedEvent = defineEvent({
  pluginId,
  name: "user.sso.unlinked",
  payload: z.object({ providerId: z.string(), userId: z.number().int() }),
});

export const userSsoPreferencesUpdatedEvent = defineEvent({
  pluginId,
  name: "user.sso.preferences_updated",
  payload: z.object({
    sources: z.partialRecord(z.enum(SSO_PROFILE_FIELDS), z.string().nullable()),
    sync: z.record(z.string(), z.boolean()),
    userId: z.number().int(),
  }),
});

export const userSsoProfileSyncedEvent = defineEvent({
  pluginId,
  name: "user.sso.profile_synced",
  payload: z.object({
    fields: z.array(z.enum(SSO_PROFILE_FIELDS)),
    providerId: z.string(),
    trigger: z.enum(["import", "sign_in", "sync"]),
    userId: z.number().int(),
  }),
});

const memberFollowPayload = z.object({
  /** Who follows. */
  followerId: z.number().int(),
  /** The member followed. */
  followingId: z.number().int(),
});

/**
 * A member started following another member - a first follow or a refollow
 * after an unfollow. Delivery or visibility changes of an active follow do not
 * emit it.
 */
export const userFollowedEvent = defineEvent({
  pluginId,
  name: "user.followed",
  payload: memberFollowPayload,
});

/** A member stopped following another member. */
export const userUnfollowedEvent = defineEvent({
  pluginId,
  name: "user.unfollowed",
  payload: memberFollowPayload,
});

/** A member turned on two-factor sign-in (an authenticator app). */
export const userMfaEnabledEvent = defineEvent({
  pluginId,
  name: "user.mfa.enabled",
  payload: z.object({ userId: z.number().int() }),
});

/**
 * Two-factor sign-in was turned off: by the member (`user`), or reset by staff
 * (`admin`).
 */
export const userMfaDisabledEvent = defineEvent({
  pluginId,
  name: "user.mfa.disabled",
  payload: z.object({
    source: z.enum(["user", "admin"]),
    userId: z.number().int(),
  }),
});

/** A member replaced their recovery codes; the old ones no longer work. */
export const userMfaRecoveryCodesRegeneratedEvent = defineEvent({
  pluginId,
  name: "user.mfa.recovery_codes.regenerated",
  payload: z.object({ userId: z.number().int() }),
});

/** A recovery code was spent in place of an authenticator code. */
export const userMfaRecoveryCodeUsedEvent = defineEvent({
  pluginId,
  name: "user.mfa.recovery_code.used",
  payload: z.object({ remaining: z.number().int(), userId: z.number().int() }),
});

/** A member moved two-factor sign-in to another authenticator app. */
export const userMfaAppChangedEvent = defineEvent({
  pluginId,
  name: "user.mfa.app_changed",
  payload: z.object({ userId: z.number().int() }),
});

/**
 * An account was put on hold: its sessions are over and it cannot sign in. The
 * reason and the staff note are private, so they are not in the payload. A
 * timed hold ends by the clock; no event is emitted when it does.
 */
export const userHoldPlacedEvent = defineEvent({
  pluginId,
  name: "user.hold.placed",
  payload: z.object({
    /** The staff member who placed it; `null` for the system. */
    actorId: z.number().int().nullable(),
    /** `null` until somebody releases it. */
    expiresAt: z.string().nullable(),
    holdId: z.number().int(),
    placedAt: z.string(),
    userId: z.number().int(),
  }),
});

/** Staff released one hold. The account may still have others. */
export const userHoldReleasedEvent = defineEvent({
  pluginId,
  name: "user.hold.released",
  payload: z.object({
    /** The staff member who released it; `null` for the system. */
    actorId: z.number().int().nullable(),
    holdId: z.number().int(),
    releasedAt: z.string(),
    userId: z.number().int(),
  }),
});

/** Every `user.*` event core defines. */
export const userEventDefinitions = [
  userCreatedEvent,
  userDeletedEvent,
  userDeletionRequestedEvent,
  userDeletionCancelledEvent,
  userUpdatedEvent,
  userEmailVerifiedEvent,
  userPasswordUpdatedEvent,
  userAvatarUpdatedEvent,
  userCoverUpdatedEvent,
  userSessionsRevokedEvent,
  userPasskeyCreatedEvent,
  userPasskeyUpdatedEvent,
  userPasskeyDeletedEvent,
  userSsoLinkedEvent,
  userSsoUnlinkedEvent,
  userSsoPreferencesUpdatedEvent,
  userSsoProfileSyncedEvent,
  userFollowedEvent,
  userUnfollowedEvent,
  userMfaEnabledEvent,
  userMfaDisabledEvent,
  userMfaRecoveryCodesRegeneratedEvent,
  userMfaRecoveryCodeUsedEvent,
  userMfaAppChangedEvent,
  userHoldPlacedEvent,
  userHoldReleasedEvent,
];
