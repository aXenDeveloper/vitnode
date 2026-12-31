import type { Context } from "hono";

import type {
  SsoConnectionIntent,
  SsoProfileField,
} from "@/lib/shared/sso-profile";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  userSsoLinkedEvent,
  userSsoPreferencesUpdatedEvent,
  userSsoProfileSyncedEvent,
  userSsoUnlinkedEvent,
  userUpdatedEvent,
} from "@/events/users";
import {
  removeMemberAccess,
  saveSignInAccess,
  signInScopes,
} from "@/integrations/member-access";
import {
  AccountHeldError,
  assertCanAuthenticate,
  bindAuthProof,
  lockEligibleAccount,
} from "@/lib/account-holds/auth-state";
import { describeError } from "@/lib/error-details";
import { profileTextRefusal } from "@/lib/moderation/spam/profile";
import { skipsWordFilter } from "@/lib/moderation/spam/trust";
import {
  ssoConnectedNotification,
  ssoDisconnectedNotification,
} from "@/lib/notifications/core-types";
import { isPasswordSignInEnabled } from "@/lib/password-sign-in";
import { resolvePersonalInfoPolicy } from "@/lib/personal-info-policy";
import { sendSecurityAlert } from "@/lib/security-alerts";
import { createRandomToken, hashSessionToken } from "@/lib/session-token";
import {
  SSO_CONNECTION_STATE_PREFIX,
  SSO_PROFILE_FIELDS,
  ssoConnectionIntentOfState,
} from "@/lib/shared/sso-profile";
import {
  type AvatarImportOutcome,
  type AvatarImportRequest,
  importProviderAvatar,
} from "@/lib/sso-avatar-import";
import {
  PROFILE_VALUE_KEY,
  restrictProfile,
  supportedProfileFields,
} from "@/lib/sso-profile";
import { pkceChallengeS256, randomSsoSecret } from "@/lib/sso-protocol";
import { resolveUserImagePolicy } from "@/lib/user-images";

import type { SSOAdapter } from "./sso";
import type {
  SsoAccountProfile,
  SsoConnectionRecord,
  SsoConnectionStore,
  SsoProfileValues,
  SsoSignInFacts,
  SsoWriteGuard,
} from "./sso-connection-store";

import { invalidateSessionCacheForUser } from "./session-revoke";
import { drizzleSsoConnectionStore } from "./sso-connection-store";
import {
  fetchSsoIdentity,
  type SsoAttemptSecrets,
  type SSOCallbackResponse,
  SSOCancelledError,
} from "./sso-identity";

export const SSO_CONNECTION_STATE_TTL_MS = 10 * 60_000;

const SSO_IMPORT_PREVIEW_TTL_MS = 10 * 60_000;

export type SsoConnectionErrorCode =
  /** They turned the request down at the provider. */
  | "access_denied"
  /** Staff only: a member on hold has no session to get this far with. */
  | "account_held"
  | "account_mismatch"
  | "account_taken"
  | "invalid_fields"
  | "invalid_source"
  | "invalid_state"
  | "last_sign_in_method"
  | "not_connected"
  | "nothing_to_sync"
  | "preview_not_found"
  | "provider_already_connected"
  | "provider_error"
  | "provider_not_found";

type SsoConnectionErrorStatus = 400 | 404 | 409 | 502;

export class SsoConnectionError extends Error {
  constructor(code: SsoConnectionErrorCode, status: SsoConnectionErrorStatus) {
    super(code);
    this.name = "SsoConnectionError";
    this.code = code;
    this.status = status;
  }

  readonly code: SsoConnectionErrorCode;
  readonly status: SsoConnectionErrorStatus;
}

export type SsoFieldOutcome =
  | "failed"
  | "missing"
  | "not_allowed"
  | "unchanged"
  | "updated";

export type SsoFieldOutcomes = Partial<
  Record<SsoProfileField, SsoFieldOutcome>
>;

export interface SsoProfilePolicy {
  avatar: { allowed: boolean; maxBytes: number };
  firstName: boolean;
  lastName: boolean;
}

export interface SsoProviderIdentity {
  email: null | string;
  id: string;
  profile: SsoProfileValues;
  username: null | string;
}

type SsoSyncTrigger = "import" | "sign_in" | "sync";

const keepsSignInMethod = ({
  configuredProviderIds,
  facts,
  passkeysEnabled,
  passwordEnabled,
}: {
  configuredProviderIds: readonly string[];
  facts: SsoSignInFacts;
  passkeysEnabled: boolean;
  passwordEnabled: boolean;
}): boolean =>
  (passwordEnabled && facts.hasPassword) ||
  (passkeysEnabled && facts.passkeys > 0) ||
  // A site has a handful of providers.
  // react-doctor-disable-next-line react-doctor/js-set-map-lookups
  facts.otherSsoProviderIds.some(id => configuredProviderIds.includes(id));

const randomState = (intent: SsoConnectionIntent): string =>
  `${SSO_CONNECTION_STATE_PREFIX[intent]}${createRandomToken()}`;

const uniqueFields = (fields: readonly SsoProfileField[]): SsoProfileField[] =>
  SSO_PROFILE_FIELDS.filter(field => fields.includes(field));

const toPublicConnection = (connection: SsoConnectionRecord) => ({
  accountLabel: connection.providerEmail ?? connection.providerUsername,
  connectedAt: connection.createdAt,
  email: connection.providerEmail,
  syncOnSignIn: connection.syncOnSignIn,
});

export class SsoConnectionModel {
  constructor(c: Context<EnvVitNode>) {
    this.c = c;
  }

  protected readonly c: Context<EnvVitNode>;

  private adapter(providerId: string): SSOAdapter {
    const adapter = this.adapters.find(one => one.id === providerId);
    if (!adapter) throw new SsoConnectionError("provider_not_found", 404);

    return adapter;
  }

  private async applyAvatar({
    account,
    connection,
    policy,
    profile,
  }: {
    account: SsoAccountProfile;
    connection: SsoConnectionRecord;
    policy: SsoProfilePolicy;
    profile: SsoProfileValues;
  }): Promise<SsoFieldOutcome> {
    if (!profile.avatarUrl) return "missing";
    if (!policy.avatar.allowed) return "not_allowed";

    try {
      const outcome = await this.importAvatar({
        currentAvatarId: account.avatarId,
        // The download runs outside any lock, so the write checks afresh.
        guard: this.guard(account.id),
        maxBytes: policy.avatar.maxBytes,
        previous: {
          fileId: connection.avatarFileId,
          sha256: connection.avatarSha256,
          sourceUrl: connection.avatarSourceUrl,
        },
        url: profile.avatarUrl,
        userId: account.id,
      });

      if (outcome.status === "unchanged") return "unchanged";

      await this.store.recordAvatar(
        {
          fileId: outcome.fileId,
          providerId: connection.providerId,
          sha256: outcome.sha256,
          sourceUrl: outcome.sourceUrl,
          userId: account.id,
        },
        this.guard(account.id),
      );

      return "updated";
    } catch (error) {
      await this.warn("avatar import", error);

      return "failed";
    }
  }

  private async applyProfile({
    connection,
    fields,
    profile,
    trigger,
  }: {
    connection: SsoConnectionRecord;
    fields: readonly SsoProfileField[];
    profile: SsoProfileValues;
    trigger: SsoSyncTrigger;
  }): Promise<SsoFieldOutcomes> {
    const account = await this.store.readAccount(connection.userId);
    if (!account) throw new SsoConnectionError("not_connected", 404);

    const policy = await this.profilePolicy(account);
    const results: SsoFieldOutcomes = {};
    const names: Partial<Pick<SsoProfileValues, "firstName" | "lastName">> = {};

    for (const field of ["firstName", "lastName"] as const) {
      if (!fields.includes(field)) continue;

      const value = profile[field];
      if (!value) {
        results[field] = "missing";
      } else if (!policy[field]) {
        results[field] = "not_allowed";
      } else if (account[field] === value) {
        results[field] = "unchanged";
        // At most two names, and only the changed ones are checked.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
      } else if (await this.isRefusedName(account, field, value)) {
        results[field] = "not_allowed";
      } else {
        names[field] = value;
        results[field] = "updated";
      }
    }

    if (Object.keys(names).length > 0) {
      await this.store.writeNames(
        { userId: account.id, values: names },
        this.guard(account.id),
      );
      await this.refreshSessions(account.id);
      await this.c.get("events").emit(userUpdatedEvent, {
        email: account.email,
        name: account.name,
        userId: account.id,
      });
    }

    if (fields.includes("avatar")) {
      results.avatar = await this.applyAvatar({
        account,
        connection,
        policy,
        profile,
      });
    }

    const updated = SSO_PROFILE_FIELDS.filter(
      field => results[field] === "updated",
    );
    if (updated.length > 0) {
      await this.c.get("events").emit(userSsoProfileSyncedEvent, {
        fields: updated,
        providerId: connection.providerId,
        trigger,
        userId: account.id,
      });
    }

    return results;
  }

  private async fetchIdentity(
    adapter: SSOAdapter,
    response: SSOCallbackResponse,
    secrets: SsoAttemptSecrets,
  ): ReturnType<typeof fetchSsoIdentity> {
    try {
      return await fetchSsoIdentity(adapter, response, secrets);
    } catch (error) {
      if (error instanceof SSOCancelledError) {
        throw new SsoConnectionError("access_denied", 400);
      }
      await this.warn("provider request", error);
      throw new SsoConnectionError("provider_error", 502);
    }
  }

  /**
   * Refuses a write to an account on hold, inside the write's transaction.
   */
  private guard(userId: number): SsoWriteGuard {
    return async tx => await lockEligibleAccount(this.c, tx, userId);
  }

  /**
   * Whether a word filter for profiles refuses the name. During a sign-in
   * nobody is signed in yet, so the member's own roles decide who skips it.
   */
  private async isRefusedName(
    account: { id: number; roleId: number },
    field: "firstName" | "lastName",
    value: string,
  ): Promise<boolean> {
    if (await skipsWordFilter(this.c, account)) return false;

    return (
      (await profileTextRefusal(
        this.c,
        { [field]: value },
        { userId: account.id },
      )) !== null
    );
  }

  /**
   * Tells staff why their change to a member on hold was refused. Everybody
   * else gets the plain `403` of {@link AccountHeldError}.
   */
  private async namingHold<T>(change: () => Promise<T>): Promise<T> {
    try {
      return await change();
    } catch (error) {
      if (error instanceof AccountHeldError && this.c.get("admin")) {
        throw new SsoConnectionError("account_held", 409);
      }

      throw error;
    }
  }

  private async sourcedFields({
    adapter,
    providerId,
    userId,
  }: {
    adapter: SSOAdapter;
    providerId: string;
    userId: number;
  }): Promise<SsoProfileField[]> {
    const supported = supportedProfileFields(adapter);
    const sources = await this.store.listSources(userId);

    return uniqueFields(
      sources
        .filter(
          source =>
            source.providerId === providerId &&
            // At most three profile fields.
            // react-doctor-disable-next-line react-doctor/js-set-map-lookups
            supported.includes(source.field),
        )
        .map(source => source.field),
    );
  }

  private async warn(step: string, error: unknown) {
    try {
      await this.c
        .get("log")
        .warn(`SSO connection ${step} failed: ${describeError(error)}`);
    } catch {
      // The logger writes to the same database; nothing more to do.
    }
  }

  async afterSignIn({
    identity,
    providerId,
    userId,
  }: {
    identity: SsoProviderIdentity;
    providerId: string;
    userId: number;
  }): Promise<void> {
    try {
      await this.store.recordSignIn(
        {
          providerEmail: identity.email,
          providerId,
          providerUsername: identity.username,
          userId,
        },
        this.guard(userId),
      );

      const connection = await this.store.findConnection({
        providerId,
        userId,
      });
      if (!connection?.syncOnSignIn) return;

      const fields = await this.sourcedFields({
        adapter: this.adapter(providerId),
        providerId,
        userId,
      });
      if (fields.length === 0) return;

      await this.applyProfile({
        connection,
        fields,
        profile: identity.profile,
        trigger: "sign_in",
      });
    } catch (error) {
      await this.warn("sign-in sync", error);
    }
  }

  async applyImport({
    fields,
    providerId,
    userId,
  }: {
    fields: readonly SsoProfileField[];
    providerId: string;
    userId: number;
  }): Promise<{ manualFields: SsoProfileField[]; results: SsoFieldOutcomes }> {
    const selected = uniqueFields(fields);
    const preview = await this.store.takePreview({
      now: new Date(),
      providerId,
      userId,
    });

    if (!preview?.preview) {
      throw new SsoConnectionError("preview_not_found", 404);
    }
    bindAuthProof(this.c, userId, { revision: preview.authRevision });
    await assertCanAuthenticate(this.c, userId);
    if (
      selected.length === 0 ||
      // At most three profile fields.
      // react-doctor-disable-next-line react-doctor/js-set-map-lookups
      selected.some(field => !preview.fields.includes(field))
    ) {
      throw new SsoConnectionError("invalid_fields", 400);
    }

    const connection = await this.store.findConnection({ providerId, userId });
    if (!connection) throw new SsoConnectionError("not_connected", 404);
    if (connection.providerAccountId !== preview.providerAccountId) {
      throw new SsoConnectionError("account_mismatch", 409);
    }

    const results = await this.applyProfile({
      connection,
      fields: selected,
      profile: preview.preview,
      trigger: "import",
    });

    const sourcedElsewhere = (await this.store.listSources(userId))
      .filter(
        source =>
          source.providerId !== providerId &&
          results[source.field] === "updated",
      )
      .map(source => source.field);
    const manualFields = await this.store.clearSources({
      fields: sourcedElsewhere,
      userId,
    });

    return { manualFields, results };
  }

  async authorize({
    fields = [],
    intent,
    providerId,
    userId,
  }: {
    fields?: readonly SsoProfileField[];
    intent: SsoConnectionIntent;
    providerId: string;
    userId: number;
  }): Promise<{ url: string }> {
    const adapter = this.adapter(providerId);
    const now = new Date();
    await this.store.deleteExpiredOperations(now);

    const connection = await this.store.findConnection({ providerId, userId });
    let bound: SsoProfileField[] = [];

    if (intent === "link") {
      if (connection) {
        throw new SsoConnectionError("provider_already_connected", 409);
      }
    } else if (intent === "sync") {
      if (!connection) throw new SsoConnectionError("not_connected", 404);

      bound = await this.sourcedFields({ adapter, providerId, userId });
      if (bound.length === 0) {
        throw new SsoConnectionError("nothing_to_sync", 400);
      }
    } else {
      if (!connection) throw new SsoConnectionError("not_connected", 404);

      const supported = supportedProfileFields(adapter);
      bound = uniqueFields(fields);
      if (
        bound.length === 0 ||
        // At most three profile fields.
        // react-doctor-disable-next-line react-doctor/js-set-map-lookups
        bound.some(field => !supported.includes(field))
      ) {
        throw new SsoConnectionError("invalid_fields", 400);
      }
    }

    const authRevision = await assertCanAuthenticate(this.c, userId);
    const state = randomState(intent);
    const codeVerifier = randomSsoSecret(48);
    const nonce = randomSsoSecret();
    const scopes = intent === "link" ? signInScopes(this.c, providerId) : [];
    await this.store.saveOperation(
      {
        authRevision,
        codeVerifier,
        expiresAt: new Date(now.getTime() + SSO_CONNECTION_STATE_TTL_MS),
        fields: bound,
        intent,
        nonce,
        preview: null,
        providerAccountId: connection?.providerAccountId ?? null,
        providerId,
        tokenHash: await hashSessionToken(state),
        userId,
      },
      this.guard(userId),
    );

    return {
      url: adapter.getUrl({
        codeChallenge: pkceChallengeS256(codeVerifier),
        codeChallengeMethod: "S256",
        nonce,
        ...(scopes.length > 0 ? { scopes } : {}),
        state,
      }),
    };
  }

  async callback({
    providerId,
    state,
    user,
    ...response
  }: SSOCallbackResponse & {
    providerId: string;
    state: string;
    user: { email: string; id: number };
  }): Promise<{
    intent: SsoConnectionIntent;
    providerId: string;
    results?: SsoFieldOutcomes;
  }> {
    const intent = ssoConnectionIntentOfState(state);
    if (!intent) throw new SsoConnectionError("invalid_state", 400);

    const operation = await this.store.consumeOperation(
      await hashSessionToken(state),
    );
    const now = new Date();

    if (
      operation?.intent !== intent ||
      operation.expiresAt <= now ||
      operation.providerId !== providerId ||
      operation.userId !== user.id
    ) {
      throw new SsoConnectionError("invalid_state", 400);
    }

    const adapter = this.adapter(providerId);
    if (!(operation.codeVerifier && operation.nonce)) {
      throw new SsoConnectionError("invalid_state", 400);
    }
    // The provider call below takes a while: bind the writes after it to the
    // account as it was when the member set off.
    bindAuthProof(this.c, user.id, { revision: operation.authRevision });
    await assertCanAuthenticate(this.c, user.id);
    const { identity, token } = await this.fetchIdentity(adapter, response, {
      codeVerifier: operation.codeVerifier,
      nonce: operation.nonce,
      state,
    });

    if (intent === "link") {
      const outcome = await this.store.link(
        {
          providerAccountId: identity.id,
          providerEmail: identity.email,
          providerId,
          providerUsername: identity.username,
          userId: user.id,
        },
        this.guard(user.id),
      );

      if (outcome === "taken") {
        throw new SsoConnectionError("account_taken", 409);
      }
      if (outcome === "provider_in_use") {
        throw new SsoConnectionError("provider_already_connected", 409);
      }
      if (outcome === "linked") {
        await sendSecurityAlert(this.c, async notifications =>
          notifications.publish({
            actorId: null,
            data: { provider: adapter.name },
            idempotencyKey: `sso-connected:${user.id}:${providerId}:${Date.now()}`,
            recipients: [user.id],
            type: ssoConnectedNotification,
          }),
        );
        await this.c.get("events").emit(userSsoLinkedEvent, {
          email: user.email,
          providerId,
          userId: user.id,
        });
        await saveSignInAccess(this.c, {
          accountId: identity.id,
          provider: providerId,
          token,
          userId: user.id,
        });
      }

      return { intent, providerId };
    }

    const connection = await this.store.findConnection({
      providerId,
      userId: user.id,
    });
    if (!connection) throw new SsoConnectionError("not_connected", 404);
    if (connection.providerAccountId !== identity.id) {
      throw new SsoConnectionError("account_mismatch", 409);
    }

    await this.store.recordSignIn(
      {
        providerEmail: identity.email,
        providerId,
        providerUsername: identity.username,
        userId: user.id,
      },
      this.guard(user.id),
    );

    if (intent === "sync") {
      const stillSourced = await this.sourcedFields({
        adapter,
        providerId,
        userId: user.id,
      });
      const fields = operation.fields.filter(field =>
        // At most three profile fields.
        // react-doctor-disable-next-line react-doctor/js-set-map-lookups
        stillSourced.includes(field),
      );
      const results =
        fields.length > 0
          ? await this.applyProfile({
              connection,
              fields,
              profile: identity.profile,
              trigger: "sync",
            })
          : {};

      return { intent, providerId, results };
    }

    await this.store.savePreview(
      {
        authRevision: operation.authRevision,
        expiresAt: new Date(now.getTime() + SSO_IMPORT_PREVIEW_TTL_MS),
        fields: operation.fields,
        intent: "preview",
        preview: restrictProfile(identity.profile, operation.fields),
        providerAccountId: identity.id,
        providerId,
        tokenHash: null,
        userId: user.id,
      },
      this.guard(user.id),
    );

    return { intent, providerId };
  }

  async clearSourcesAfterManualEdit({
    fields,
    userId,
  }: {
    fields: readonly SsoProfileField[];
    userId: number;
  }): Promise<SsoProfileField[]> {
    return await this.store.clearSources({
      fields: uniqueFields(fields),
      userId,
    });
  }

  async discardPreview({
    providerId,
    userId,
  }: {
    providerId: string;
    userId: number;
  }): Promise<void> {
    await this.store.takePreview({ now: new Date(), providerId, userId });
  }

  async disconnect({
    providerId,
    userId,
  }: {
    providerId: string;
    userId: number;
  }): Promise<void> {
    const configuredProviderIds = this.adapters.map(adapter => adapter.id);
    const passwordEnabled = isPasswordSignInEnabled(this.c);
    const passkeysEnabled = this.c.get("core").authorization.passkeys.enabled;

    // Disconnecting would free the provider account for somebody else, so not
    // even staff may do it while the member is on hold.
    const outcome = await this.namingHold(
      async () =>
        await this.store.disconnect(
          {
            canDisconnect: facts =>
              keepsSignInMethod({
                configuredProviderIds,
                facts,
                passkeysEnabled,
                passwordEnabled,
              }),
            providerId,
            userId,
          },
          this.guard(userId),
        ),
    );

    if (outcome === "not_found") {
      throw new SsoConnectionError("not_connected", 404);
    }
    if (outcome === "blocked") {
      throw new SsoConnectionError("last_sign_in_method", 409);
    }

    await sendSecurityAlert(this.c, async notifications =>
      notifications.publish({
        actorId: null,
        data: {
          provider:
            this.adapters.find(one => one.id === providerId)?.name ??
            providerId,
        },
        idempotencyKey: `sso-disconnected:${userId}:${providerId}:${Date.now()}`,
        recipients: [userId],
        type: ssoDisconnectedNotification,
      }),
    );
    await this.c
      .get("events")
      .emit(userSsoUnlinkedEvent, { providerId, userId });
    try {
      await removeMemberAccess(this.c, {
        provider: providerId,
        userId,
      });
    } catch (error) {
      await this.warn("plugin permission removal", error);
    }
  }

  async importAvatar(
    request: AvatarImportRequest,
  ): Promise<AvatarImportOutcome> {
    return await importProviderAvatar(this.c, request);
  }

  async overview(userId: number) {
    const [connections, sources, facts] = await Promise.all([
      this.store.listConnections(userId),
      this.store.listSources(userId),
      this.store.signInFacts(userId),
    ]);
    const passwordEnabled = isPasswordSignInEnabled(this.c);
    const passkeysEnabled = this.c.get("core").authorization.passkeys.enabled;
    const sourceOf = (field: SsoProfileField) =>
      sources.find(source => source.field === field)?.providerId ?? null;

    const configured = this.adapters.map(adapter => ({
      available: true,
      icon: adapter.icon ?? null,
      id: adapter.id,
      name: adapter.name,
      profileFields: supportedProfileFields(adapter),
    }));
    const orphaned = connections
      .filter(
        connection => !configured.some(one => one.id === connection.providerId),
      )
      .map(connection => ({
        available: false,
        icon: null,
        id: connection.providerId,
        name: connection.providerId,
        profileFields: [],
      }));

    return {
      providers: [...configured, ...orphaned].map(provider => {
        const connection = connections.find(
          one => one.providerId === provider.id,
        );

        return {
          ...provider,
          connection: connection ? toPublicConnection(connection) : null,
        };
      }),
      signIn: {
        hasPassword: passwordEnabled && facts.hasPassword,
        passkeys: passkeysEnabled ? facts.passkeys : 0,
        passkeysEnabled,
        passwordEnabled,
      },
      sources: {
        avatar: sourceOf("avatar"),
        firstName: sourceOf("firstName"),
        lastName: sourceOf("lastName"),
      },
    };
  }

  async preview({
    providerId,
    userId,
  }: {
    providerId: string;
    userId: number;
  }) {
    const [operation, account] = await Promise.all([
      this.store.findPreview({ now: new Date(), providerId, userId }),
      this.store.readAccount(userId),
    ]);
    if (!(operation?.preview && account)) {
      throw new SsoConnectionError("preview_not_found", 404);
    }

    const [policy, sources] = await Promise.all([
      this.profilePolicy(account),
      this.store.listSources(userId),
    ]);
    const { preview } = operation;

    return {
      expiresAt: operation.expiresAt,
      fields: operation.fields.map(field => ({
        allowed: field === "avatar" ? policy.avatar.allowed : policy[field],
        current: field === "avatar" ? null : account[field],
        field,
        incoming: preview[PROFILE_VALUE_KEY[field]],
        source:
          sources.find(source => source.field === field)?.providerId ?? null,
      })),
    };
  }

  async profilePolicy(account: {
    id: number;
    roleId: number;
  }): Promise<SsoProfilePolicy> {
    const [personal, images] = await Promise.all([
      resolvePersonalInfoPolicy(this.c, account),
      resolveUserImagePolicy(this.c, account),
    ]);

    return {
      avatar: images.avatar,
      firstName: personal.canEdit && personal.fields.firstName,
      lastName: personal.canEdit && personal.fields.lastName,
    };
  }

  async refreshSessions(userId: number): Promise<void> {
    await invalidateSessionCacheForUser(this.c, userId);
  }

  async savePreferences({
    sources,
    sync,
    userId,
  }: {
    sources: Partial<Record<SsoProfileField, null | string>>;
    sync: Record<string, boolean>;
    userId: number;
  }): Promise<void> {
    const connections = await this.store.listConnections(userId);
    const connected = new Set(connections.map(one => one.providerId));

    for (const field of SSO_PROFILE_FIELDS) {
      const providerId = sources[field];
      if (!providerId) continue;

      const adapter = this.adapters.find(one => one.id === providerId);
      if (!(
        connected.has(providerId) &&
        adapter &&
        supportedProfileFields(adapter).includes(field)
      )) {
        throw new SsoConnectionError("invalid_source", 400);
      }
    }

    if (Object.keys(sync).some(providerId => !connected.has(providerId))) {
      throw new SsoConnectionError("invalid_source", 400);
    }

    const outcome = await this.namingHold(
      async () =>
        await this.store.savePreferences(
          { sources, sync, userId },
          this.guard(userId),
        ),
    );
    if (outcome === "not_connected") {
      throw new SsoConnectionError("not_connected", 409);
    }

    await this.c
      .get("events")
      .emit(userSsoPreferencesUpdatedEvent, { sources, sync, userId });
  }

  private get adapters(): SSOAdapter[] {
    return this.c.get("core").authorization.ssoAdapters;
  }

  get store(): SsoConnectionStore {
    return drizzleSsoConnectionStore(this.c.get("db"));
  }
}
