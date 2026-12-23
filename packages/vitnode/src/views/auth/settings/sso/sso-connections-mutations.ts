import type { SsoAssertion } from "@vitnode/api/lib/shared/sso-assertion";
import type {
  SsoConnectionIntent,
  SsoProfileField,
} from "@vitnode/api/lib/shared/sso-profile";

import { manifest } from "@vitnode/api/manifest";

import { fetcherClient } from "@/lib/fetcher-client";
import { isIdentityConfirmationCancelled } from "@/lib/fetcher/identity-confirmation";
import { errorCodeOf } from "@/views/auth/sso/error-code-of";

import type { SsoProfileSources } from "./sso-connections-query";

const CREDENTIALS = { credentials: "include" } as const;

const failed = <Failure>(failure: Failure) => ({ failure, ok: false as const });

const providerParam = (providerId: string) => ({
  providerId: encodeURIComponent(providerId),
});

export type StartSsoConnectionFailure =
  /** They closed the "Confirm it's you" prompt. */
  | "cancelled"
  | "invalid_fields"
  | "not_connected"
  | "nothing_to_sync"
  | "provider_already_connected"
  | "provider_not_found"
  | "reauthentication_required"
  | "server_error";

export type StartSsoConnectionResult =
  | { failure: StartSsoConnectionFailure; ok: false }
  | { ok: true; url: string };

export type StartSsoConnection = (args: {
  fields?: SsoProfileField[];
  intent: SsoConnectionIntent;
  providerId: string;
}) => Promise<StartSsoConnectionResult>;

const START_FAILURES: readonly StartSsoConnectionFailure[] = [
  "invalid_fields",
  "not_connected",
  "nothing_to_sync",
  "provider_already_connected",
  "provider_not_found",
  "reauthentication_required",
];

export const startSsoConnectionInBrowser: StartSsoConnection = async ({
  fields,
  intent,
  providerId,
}) => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { fields, intent }, params: providerParam(providerId) },
      method: "post",
      module: "users/sso/connections",
      options: CREDENTIALS,
      path: "/{providerId}/authorize",
    });

    if (response.status === 200) {
      const body = await response.json();
      if ("url" in body) return { ok: true, url: body.url };
    }

    if (isIdentityConfirmationCancelled(response)) return failed("cancelled");

    const code = await errorCodeOf(response);
    const known = START_FAILURES.find(failure => failure === code);

    return failed(known ?? "server_error");
  } catch {
    return failed("server_error");
  }
};

export type CompleteSsoConnectionFailure =
  | "access_denied"
  | "account_mismatch"
  | "account_taken"
  | "invalid_state"
  | "not_connected"
  | "provider_already_connected"
  | "provider_error"
  | "server_error"
  | "unauthenticated";

export type CompleteSsoConnectionResult =
  | { failure: CompleteSsoConnectionFailure; ok: false }
  | {
      intent: SsoConnectionIntent;
      ok: true;
      results?: Partial<Record<SsoProfileField, SsoFieldOutcome>>;
    };

const COMPLETE_FAILURES: readonly CompleteSsoConnectionFailure[] = [
  "access_denied",
  "account_mismatch",
  "account_taken",
  "invalid_state",
  "not_connected",
  "provider_already_connected",
  "provider_error",
];

/** What the provider sent back: a code, or a signed OpenID 2.0 answer. */
export type SsoConnectionResponse =
  | { assertion: SsoAssertion }
  | { code: string; user?: string };

export const completeSsoConnectionInBrowser = async ({
  providerId,
  state,
  ...response
}: SsoConnectionResponse & {
  providerId: string;
  state: string;
}): Promise<CompleteSsoConnectionResult> => {
  try {
    const answer = await fetcherClient({
      plugin: manifest.id,
      args: {
        body: { ...response, state },
        params: providerParam(providerId),
      },
      method: "post",
      module: "users/sso/connections",
      options: CREDENTIALS,
      path: "/{providerId}/callback",
    });

    if (answer.status === 200) {
      const body = await answer.json();
      if ("intent" in body) {
        return { intent: body.intent, ok: true, results: body.results };
      }
    }
    if (answer.status === 401) return failed("unauthenticated");

    const errorCode = await errorCodeOf(answer);

    return failed(
      COMPLETE_FAILURES.find(failure => failure === errorCode) ??
        "server_error",
    );
  } catch {
    return failed("server_error");
  }
};

export type DisconnectSsoConnectionResult =
  | {
      /** `cancelled`: they closed the "Confirm it's you" prompt. */
      failure:
        | "cancelled"
        | "last_sign_in_method"
        | "not_connected"
        | "server_error";
      ok: false;
    }
  | { ok: true };

export type DisconnectSsoConnection = (args: {
  providerId: string;
}) => Promise<DisconnectSsoConnectionResult>;

export const disconnectSsoConnectionInBrowser: DisconnectSsoConnection =
  async ({ providerId }) => {
    try {
      const response = await fetcherClient({
        plugin: manifest.id,
        args: { params: providerParam(providerId) },
        method: "delete",
        module: "users/sso/connections",
        options: CREDENTIALS,
        path: "/{providerId}",
      });

      if (response.status === 200) return { ok: true };
      if (response.status === 404) return failed("not_connected");
      if (response.status === 409) return failed("last_sign_in_method");
      if (isIdentityConfirmationCancelled(response)) return failed("cancelled");

      return failed("server_error");
    } catch {
      return failed("server_error");
    }
  };

export type SaveSsoPreferencesResult =
  | { failure: "invalid_source" | "server_error"; ok: false }
  | { ok: true };

export type SaveSsoPreferences = (args: {
  sources: Partial<SsoProfileSources>;
  sync: Record<string, boolean>;
}) => Promise<SaveSsoPreferencesResult>;

export const saveSsoPreferencesInBrowser: SaveSsoPreferences = async ({
  sources,
  sync,
}) => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { sources, sync } },
      method: "put",
      module: "users/sso/connections",
      options: CREDENTIALS,
      path: "/preferences",
    });

    if (response.status === 200) return { ok: true };
    if (response.status === 400 || response.status === 409) {
      return failed("invalid_source");
    }

    return failed("server_error");
  } catch {
    return failed("server_error");
  }
};

export type SsoFieldOutcome =
  | "failed"
  | "missing"
  | "not_allowed"
  | "unchanged"
  | "updated";

export type ApplySsoImportResult =
  | {
      failure: "account_mismatch" | "preview_not_found" | "server_error";
      ok: false;
    }
  | {
      manualFields: SsoProfileField[];
      ok: true;
      results: Partial<Record<SsoProfileField, SsoFieldOutcome>>;
    };

export type ApplySsoImport = (args: {
  fields: SsoProfileField[];
  providerId: string;
}) => Promise<ApplySsoImportResult>;

export const applySsoImportInBrowser: ApplySsoImport = async ({
  fields,
  providerId,
}) => {
  try {
    const response = await fetcherClient({
      plugin: manifest.id,
      args: { body: { fields }, params: providerParam(providerId) },
      method: "post",
      module: "users/sso/connections",
      options: CREDENTIALS,
      path: "/{providerId}/import",
    });

    if (response.status === 200) {
      const body = await response.json();
      if ("results" in body) {
        return {
          manualFields: body.manualFields,
          ok: true,
          results: body.results,
        };
      }
    }
    if (response.status === 404) return failed("preview_not_found");
    if (response.status === 409) return failed("account_mismatch");

    return failed("server_error");
  } catch {
    return failed("server_error");
  }
};

export type DiscardSsoImport = (args: { providerId: string }) => Promise<void>;

export const discardSsoImportInBrowser: DiscardSsoImport = async ({
  providerId,
}) => {
  try {
    await fetcherClient({
      plugin: manifest.id,
      args: { params: providerParam(providerId) },
      method: "delete",
      module: "users/sso/connections",
      options: CREDENTIALS,
      path: "/{providerId}/import",
    });
  } catch {
    return;
  }
};
