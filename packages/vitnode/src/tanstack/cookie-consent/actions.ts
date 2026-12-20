import type { QueryClient } from "@tanstack/react-query";
import type {
  CookieConsentAction,
  OptionalCookieConsentPurpose,
} from "@vitnode/api/lib/cookie-consent-state";

import { grantedPurposesOfChoice } from "@vitnode/api/lib/cookie-consent-state";

import { cookieConsentStore } from "@/lib/cookie-consent/store";

import {
  cookieConsentConfigQueryOptions,
  saveCookieConsentChoice,
} from "./query";

/** What happened to a choice, for the toast. */
export type CookieConsentSubmitResult = "failed" | "saved" | "stale_policy";

/**
 * Sends a choice from the banner or the dialog. Purposes the choice takes
 * away stop before the request leaves; purposes it adds start only after the
 * server confirmed. A stale policy reloads the config so the visitor answers
 * the current one. Browser-only; never throws.
 */
export const submitCookieConsentChoice = async (
  queryClient: QueryClient,
  {
    action,
    purposes,
    source,
  }: {
    action: CookieConsentAction;
    purposes?: Partial<Record<OptionalCookieConsentPurpose, boolean>>;
    source: "banner" | "settings";
  },
): Promise<CookieConsentSubmitResult> => {
  const { config } = cookieConsentStore.getSnapshot();
  if (!config) return "failed";
  const granted = grantedPurposesOfChoice(
    { action, purposes },
    config.purposes.map(purpose => purpose.id),
  );
  cookieConsentStore.beginChoice({ action, granted, purposes, source });

  const outcome = await saveCookieConsentChoice({
    action,
    policyVersion: config.version,
    purposes,
    source,
  });
  if (outcome.status === "saved") {
    cookieConsentStore.confirmChoice();

    return "saved";
  }

  cookieConsentStore.failChoice();
  if (outcome.status === "stale_policy") {
    await queryClient
      .invalidateQueries({
        queryKey: cookieConsentConfigQueryOptions().queryKey,
      })
      .catch(() => undefined);
  }

  return outcome.status;
};

/** Sends the pending choice again after a failure. */
export const retryCookieConsentChoice = async (
  queryClient: QueryClient,
): Promise<CookieConsentSubmitResult> => {
  const pending = cookieConsentStore.getSnapshot().pendingChoice;
  if (!pending) return "saved";

  return await submitCookieConsentChoice(queryClient, pending);
};
