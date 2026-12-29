import type { SsoProfileField } from "@vitnode/api/lib/shared/sso-profile";

import { decodeSsoAssertion } from "@vitnode/api/lib/shared/sso-assertion";

import type {
  CompleteSsoConnectionFailure,
  CompleteSsoConnectionResult,
  SsoConnectionResponse,
  SsoFieldOutcome,
} from "./sso-connections-mutations";

export interface SsoConnectionCallbackSearch {
  code?: string;
  error?: string;
  openid?: string;
  state?: string;
  user?: string;
}

export interface SsoConnectionCallbackTarget {
  connected?: string;
  error?: CompleteSsoConnectionFailure;
  import?: string;
  provider?: string;
  results?: Partial<Record<SsoProfileField, SsoFieldOutcome>>;
  synced?: string;
}

/** The one kind of answer the address holds, or `null` for none or both. */
const responseOf = ({
  code,
  openid,
  user,
}: SsoConnectionCallbackSearch): null | SsoConnectionResponse => {
  if (openid) {
    const assertion = code ? null : decodeSsoAssertion(openid);

    return assertion && { assertion };
  }

  return code ? { code, ...(user ? { user } : {}) } : null;
};

export const ssoConnectionCallbackTarget = async ({
  complete,
  providerId,
  search,
}: {
  complete: (
    args: SsoConnectionResponse & { providerId: string; state: string },
  ) => Promise<CompleteSsoConnectionResult>;
  providerId: string;
  search: SsoConnectionCallbackSearch;
}): Promise<SsoConnectionCallbackTarget> => {
  if (search.error) {
    return {
      error:
        search.error === "access_denied" ? "access_denied" : "provider_error",
      provider: providerId,
    };
  }

  const response = responseOf(search);
  if (!(response && search.state)) {
    return { error: "invalid_state", provider: providerId };
  }

  const result = await complete({
    ...response,
    providerId,
    state: search.state,
  });

  if (!result.ok) return { error: result.failure, provider: providerId };

  if (result.intent === "link") return { connected: providerId };
  if (result.intent === "sync") {
    return { results: result.results ?? {}, synced: providerId };
  }

  return { import: providerId };
};
