import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { Context } from "hono";

import { getCookie } from "hono/cookie";

import type { PasskeyErrorCode } from "@/modules/users/passkeys/passkeys.schema";

import {
  userPasskeyCreatedEvent,
  userPasskeyDeletedEvent,
  userPasskeyUpdatedEvent,
} from "@/events/users";
import {
  ACCOUNT_ON_HOLD,
  AccountHeldError,
  AccountOnHoldError,
  assertProvenMemberCanAuthenticate,
  bindAuthProof,
  lockEligibleAccount,
} from "@/lib/account-holds/auth-state";
import { deleteAuthCookie, setAuthCookie } from "@/lib/auth-cookie";
import { isStaff } from "@/lib/check-staff-permission";
import { CONFIG } from "@/lib/config";
import { describeError } from "@/lib/error-details";
import {
  passkeyAddedNotification,
  passkeyRemovedNotification,
} from "@/lib/notifications/core-types";
import { isPasswordSignInEnabled } from "@/lib/password-sign-in";
import { sendSecurityAlert } from "@/lib/security-alerts";
import { createRandomToken, hashSessionToken } from "@/lib/session-token";

import type {
  PasskeyCeremony,
  PasskeyRecord,
  PasskeyRecoveryFacts,
  PasskeyStore,
} from "./passkey-store";

import { defaultPasskeyName, normalizePasskeyName } from "./passkey-names";
import { drizzlePasskeyStore } from "./passkey-store";
import { SessionModel } from "./session";
import { SessionAdminModel } from "./session-admin";

// Other API routes and SSR don't need WebAuthn's certificate handlers.
const loadWebAuthn = async () =>
  Promise.all([
    import("@simplewebauthn/server"),
    import("@simplewebauthn/server/helpers"),
  ]);

export const PASSKEY_CHALLENGE_TTL_MS = 5 * 60_000;

export const PASSKEY_ADMIN_CHALLENGE_TTL_MS = 2 * 60_000;

const CHALLENGE_TTL_MS: Record<PasskeyCeremony, number> = {
  admin_sign_in: PASSKEY_ADMIN_CHALLENGE_TTL_MS,
  authentication: PASSKEY_CHALLENGE_TTL_MS,
  identity_confirm: PASSKEY_ADMIN_CHALLENGE_TTL_MS,
  registration: PASSKEY_CHALLENGE_TTL_MS,
};

export type PasskeySignInCeremony = Exclude<PasskeyCeremony, "registration">;

const ZERO_AAGUID = "00000000-0000-0000-0000-000000000000";

const TRANSPORTS: readonly string[] = [
  "ble",
  "cable",
  "hybrid",
  "internal",
  "nfc",
  "smart-card",
  "usb",
];

const isTransport = (value: string): boolean => TRANSPORTS.includes(value);

export const PASSKEY_ENROLLMENT_RECENT_AUTH_MS = 60 * 60_000;

export type PasskeyErrorStatus = 400 | 403 | 404 | 409;

export class PasskeyError extends Error {
  constructor(code: PasskeyErrorCode, status: PasskeyErrorStatus) {
    super(code);
    this.name = "PasskeyError";
    this.code = code;
    this.status = status;
  }

  readonly code: PasskeyErrorCode;
  readonly status: PasskeyErrorStatus;
}

export const passkeyChallengeCookieName = (
  c: Context,
  ceremony: PasskeyCeremony,
): string => `${c.get("core").authorization.cookieName}_passkey_${ceremony}`;

export const keepsRecoveryMethod = ({
  hasPassword,
  otherPasskeys,
  ssoAccounts,
}: PasskeyRecoveryFacts): boolean =>
  hasPassword || otherPasskeys > 0 || ssoAccounts > 0;

export const toPublicPasskey = (passkey: PasskeyRecord) => ({
  backedUp: passkey.backedUp,
  createdAt: passkey.createdAt,
  deviceType:
    passkey.deviceType === "multiDevice"
      ? ("multiDevice" as const)
      : ("singleDevice" as const),
  id: passkey.id,
  lastUsedAt: passkey.lastUsedAt,
  name: passkey.name,
  transports: passkey.transports,
});

export type PublicPasskey = ReturnType<typeof toPublicPasskey>;

export class PasskeyModel {
  constructor(c: Context) {
    this.c = c;
  }

  protected readonly c: Context;

  private async assertEnrollmentAllowed(userId: number) {
    if (!(await isStaff(this.c, { live: true, type: "admin", userId }))) {
      const signedInAt = await new SessionModel(
        this.c,
      ).getLastAuthenticatedAt();
      if (
        signedInAt === null ||
        Date.now() - signedInAt.getTime() > PASSKEY_ENROLLMENT_RECENT_AUTH_MS
      ) {
        throw new PasskeyError("reauthentication_required", 403);
      }

      return;
    }

    const adminSession = await new SessionAdminModel(this.c).getSession({
      extend: true,
    });
    if (adminSession?.user.id !== userId) {
      throw new PasskeyError("admin_session_required", 403);
    }
  }

  private async consumeChallenge(
    ceremony: PasskeyCeremony,
    userId: null | number,
  ) {
    const cookieName = passkeyChallengeCookieName(this.c, ceremony);
    const token = getCookie(this.c, cookieName);
    deleteAuthCookie(this.c, cookieName);

    if (!token) throw new PasskeyError("invalid_challenge", 400);

    const challenge = await this.store.consumeChallenge({
      ceremony,
      now: new Date(),
      tokenHash: await hashSessionToken(token),
      userId,
    });

    if (!challenge) throw new PasskeyError("invalid_challenge", 400);

    return challenge;
  }

  private enabledConfig() {
    const config = this.c.get("core").authorization.passkeys;
    if (!config.enabled) throw new PasskeyError("passkeys_disabled", 404);

    return config;
  }

  private async issueChallenge({
    ceremony,
    challenge,
    now,
    userId,
    webauthnUserId,
  }: {
    ceremony: PasskeyCeremony;
    challenge: string;
    now: Date;
    userId: null | number;
    webauthnUserId: null | string;
  }) {
    const store = this.store;
    const cookieName = passkeyChallengeCookieName(this.c, ceremony);
    const previous = getCookie(this.c, cookieName);
    if (previous) await store.deleteChallenge(await hashSessionToken(previous));

    const token = createRandomToken();
    const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS[ceremony]);

    await store.saveChallenge({
      ceremony,
      challenge,
      createdAt: now,
      expiresAt,
      tokenHash: await hashSessionToken(token),
      userId,
      webauthnUserId,
    });

    setAuthCookie(this.c, cookieName, token, { expires: expiresAt });
  }

  /**
   * Stops a member's own change once their account is on hold. Staff changing
   * someone else's passkeys are not the ones on hold, so they pass.
   */
  private memberGuard(userId: number) {
    return this.c.get("user")?.id === userId && !this.c.get("admin")
      ? async (tx: Omit<Context["var"]["db"], "$client">) =>
          await lockEligibleAccount(this.c, tx, userId)
      : undefined;
  }

  private warnInDevelopment(ceremony: PasskeyCeremony, error: unknown) {
    if (!CONFIG.node_development) return;

    // oxlint-disable-next-line no-console
    console.warn(
      `\x1b[34m[VitNode]\x1b[0m \x1b[33mPasskey ${ceremony} failed:\x1b[0m ${describeError(error)}`,
    );
  }

  /**
   * @param options.userId Offers only this member's passkeys, and binds the
   * challenge to them. Left out for a sign-in, where nobody is known yet.
   */
  async authenticationOptions(
    ceremony: PasskeySignInCeremony,
    { userId = null }: { userId?: null | number } = {},
  ) {
    const { rpId } = this.enabledConfig();
    const { generateAuthenticationOptions } =
      await import("@simplewebauthn/server");
    const now = new Date();

    await this.store.deleteExpiredChallenges(now);

    const allowCredentials =
      userId === null
        ? undefined
        : (await this.store.listPasskeys(userId)).map(passkey => ({
            id: passkey.credentialId,
            transports: passkey.transports.filter(isTransport),
          }));
    const options = await generateAuthenticationOptions({
      allowCredentials,
      rpID: rpId,
      timeout: CHALLENGE_TTL_MS[ceremony],
      userVerification: "required",
    });

    await this.issueChallenge({
      ceremony,
      challenge: options.challenge,
      now,
      userId,
      webauthnUserId: null,
    });

    return options;
  }

  async deletePasskey({ id, userId }: { id: number; userId: number }) {
    this.enabledConfig();
    const passwordEnabled = isPasswordSignInEnabled(this.c);
    const outcome = await this.store.deletePasskey(
      {
        canDelete: facts =>
          keepsRecoveryMethod({
            ...facts,
            hasPassword: passwordEnabled && facts.hasPassword,
          }),
        id,
        ssoProviderIds: this.c
          .get("core")
          .authorization.ssoAdapters.map(adapter => adapter.id),
        userId,
      },
      this.memberGuard(userId),
    );

    if (outcome === "not_found") throw new PasskeyError("not_found", 404);
    if (outcome === "blocked") {
      throw new PasskeyError("last_recovery_method", 409);
    }

    await sendSecurityAlert(this.c, async notifications =>
      notifications.publish({
        actorId: null,
        data: {},
        idempotencyKey: `passkey-removed:${id}`,
        recipients: [userId],
        type: passkeyRemovedNotification,
      }),
    );
    await this.c
      .get("events")
      .emit(userPasskeyDeletedEvent, { passkeyId: id, userId });
  }

  async listPasskeys(userId: number): Promise<PublicPasskey[]> {
    this.enabledConfig();
    const passkeys = await this.store.listPasskeys(userId);

    return passkeys.map(toPublicPasskey);
  }

  async registrationOptions(user: { email: string; id: number; name: string }) {
    const { rpId, rpName } = this.enabledConfig();
    await this.assertEnrollmentAllowed(user.id);
    const [{ generateRegistrationOptions }, { isoBase64URL }] =
      await loadWebAuthn();
    const store = this.store;
    const now = new Date();

    await store.deleteExpiredChallenges(now);
    const existing = await store.listPasskeys(user.id);
    const webauthnUserId =
      existing[0]?.webauthnUserId ??
      isoBase64URL.fromBuffer(crypto.getRandomValues(new Uint8Array(32)));

    const options = await generateRegistrationOptions({
      attestationType: "none",
      authenticatorSelection: {
        requireResidentKey: true,
        residentKey: "required",
        userVerification: "required",
      },
      excludeCredentials: existing.map(passkey => ({
        id: passkey.credentialId,
        transports: passkey.transports.filter(isTransport),
      })),
      rpID: rpId,
      rpName,
      timeout: PASSKEY_CHALLENGE_TTL_MS,
      userDisplayName: user.name,
      userID: isoBase64URL.toBuffer(webauthnUserId),
      userName: user.email,
    });

    await this.issueChallenge({
      ceremony: "registration",
      challenge: options.challenge,
      now,
      userId: user.id,
      webauthnUserId,
    });

    return options;
  }

  async renamePasskey({
    id,
    name,
    userId,
  }: {
    id: number;
    name: string;
    userId: number;
  }): Promise<PublicPasskey> {
    this.enabledConfig();
    const normalized = normalizePasskeyName(name);
    const passkey = normalized
      ? await this.store.renamePasskey({ id, name: normalized, userId })
      : null;

    if (!passkey) throw new PasskeyError("not_found", 404);

    await this.c.get("events").emit(userPasskeyUpdatedEvent, {
      name: passkey.name,
      passkeyId: passkey.id,
      userId,
    });

    return toPublicPasskey(passkey);
  }

  async verifyAuthentication(
    response: AuthenticationResponseJSON,
    ceremony: PasskeySignInCeremony,
    { userId = null }: { userId?: null | number } = {},
  ): Promise<{ userId: number }> {
    const { origins, rpId } = this.enabledConfig();
    const challenge = await this.consumeChallenge(ceremony, userId);
    const store = this.store;
    const denied = new PasskeyError("verification_failed", 403);

    const passkey = await store.findPasskeyByCredentialId(response.id);
    if (!passkey) throw denied;

    const { userHandle } = response.response;
    if (userHandle !== undefined && userHandle !== passkey.webauthnUserId) {
      throw denied;
    }

    const [{ verifyAuthenticationResponse }, { isoBase64URL }] =
      await loadWebAuthn();
    const verification = await verifyAuthenticationResponse({
      credential: {
        counter: passkey.counter,
        id: passkey.credentialId,
        publicKey: isoBase64URL.toBuffer(passkey.publicKey),
        transports: passkey.transports.filter(isTransport),
      },
      expectedChallenge: challenge.challenge,
      expectedOrigin: origins,
      expectedRPID: rpId,
      requireUserVerification: true,
      response,
    }).catch((error: unknown) => {
      this.warnInDevelopment(ceremony, error);

      return null;
    });

    if (!verification?.verified) throw denied;

    // The first moment the member is known: a sign-in challenge names nobody.
    // Checked before the use is recorded, against holds since it was issued.
    bindAuthProof(this.c, passkey.userId, { issuedAt: challenge.createdAt });
    try {
      await assertProvenMemberCanAuthenticate(this.c, passkey.userId);
    } catch (error) {
      // Only the public sign-in names the hold.
      if (
        error instanceof AccountOnHoldError &&
        ceremony === "authentication"
      ) {
        throw new PasskeyError(ACCOUNT_ON_HOLD, 403);
      }
      throw error instanceof AccountHeldError ? denied : error;
    }

    const { credentialBackedUp, credentialDeviceType, newCounter } =
      verification.authenticationInfo;

    const recorded = await store.recordSignIn({
      backedUp: credentialBackedUp,
      counter: newCounter,
      deviceType: credentialDeviceType,
      id: passkey.id,
      previousCounter: passkey.counter,
      usedAt: new Date(),
    });

    if (!recorded) throw denied;

    return { userId: passkey.userId };
  }

  async verifyRegistration({
    name,
    response,
    userId,
  }: {
    name?: string;
    response: RegistrationResponseJSON;
    userId: number;
  }): Promise<PublicPasskey> {
    const { origins, rpId } = this.enabledConfig();
    const challenge = await this.consumeChallenge("registration", userId);
    await this.assertEnrollmentAllowed(userId);

    if (!challenge.webauthnUserId) {
      throw new PasskeyError("invalid_challenge", 400);
    }

    const [{ verifyRegistrationResponse }, { isoBase64URL }] =
      await loadWebAuthn();
    const verification = await verifyRegistrationResponse({
      expectedChallenge: challenge.challenge,
      expectedOrigin: origins,
      expectedRPID: rpId,
      requireUserPresence: true,
      requireUserVerification: true,
      response,
    }).catch((error: unknown) => {
      this.warnInDevelopment("registration", error);

      return null;
    });

    if (!verification?.verified) {
      throw new PasskeyError("verification_failed", 400);
    }

    const { aaguid, credential, credentialBackedUp, credentialDeviceType } =
      verification.registrationInfo;
    const knownAaguid = aaguid && aaguid !== ZERO_AAGUID ? aaguid : null;
    const chosenName = name ? normalizePasskeyName(name) : "";

    const passkey = await this.store.createPasskey(
      {
        aaguid: knownAaguid,
        backedUp: credentialBackedUp,
        counter: credential.counter,
        credentialId: credential.id,
        deviceType: credentialDeviceType,
        name:
          chosenName ||
          defaultPasskeyName({
            aaguid: knownAaguid,
            userAgent: this.c.req.header("user-agent"),
          }),
        publicKey: isoBase64URL.fromBuffer(credential.publicKey),
        transports: (credential.transports ?? [])
          .filter(isTransport)
          .slice(0, TRANSPORTS.length),
        userId,
        webauthnUserId: challenge.webauthnUserId,
      },
      this.memberGuard(userId),
    );

    if (!passkey) throw new PasskeyError("already_registered", 409);

    await sendSecurityAlert(this.c, async notifications =>
      notifications.publish({
        actorId: null,
        data: { name: passkey.name },
        idempotencyKey: `passkey-added:${passkey.id}`,
        recipients: [userId],
        type: passkeyAddedNotification,
      }),
    );
    await this.c
      .get("events")
      .emit(userPasskeyCreatedEvent, { passkeyId: passkey.id, userId });

    return toPublicPasskey(passkey);
  }

  get store(): PasskeyStore {
    return drizzlePasskeyStore(this.c.get("db"));
  }
}
