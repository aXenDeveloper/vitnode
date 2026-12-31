import { QueryClient } from "@tanstack/react-query";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import type { SessionApi } from "./session-api";

import {
  ensureAuthState,
  invalidateSession,
  sessionQueryOptions,
} from "./session-query";
import { resetAuthTransport, setAuthTransport } from "./transport";

let nextSession: SessionApi = { user: null };
let nextFailure: Error | null = null;
let reads = 0;

const unreachable = () => {
  throw new Error("the session query calls no mutation");
};

setAuthTransport({
  cancelDeletionSignIn: unreachable,
  changePasswordFromReset: unreachable,
  completeSso: unreachable,
  finishAdminPasskeySignIn: unreachable,
  finishMfaRotation: unreachable,
  finishMfaSignIn: unreachable,
  finishPasskeySignIn: unreachable,
  linkSso: unreachable,
  readSession: async () => {
    reads += 1;

    if (nextFailure) return await Promise.reject(nextFailure);

    return await Promise.resolve(nextSession);
  },
  requestPasswordReset: unreachable,
  resendEmailVerification: unreachable,
  signIn: unreachable,
  signOut: unreachable,
  signUp: unreachable,
  startAdminPasskeySignIn: unreachable,
  startPasskeySignIn: unreachable,
  startSso: unreachable,
  verifyEmail: unreachable,
});

const anonymous = { user: null } as SessionApi;
const signedIn = {
  user: { id: 42, isAdmin: false, name: "Test" },
} as SessionApi;

afterAll(resetAuthTransport);

beforeEach(() => {
  nextSession = anonymous;
  nextFailure = null;
  reads = 0;
});

describe("a guard reads the session again once it has been invalidated", () => {
  it("reads once when nothing is cached", async () => {
    const queryClient = new QueryClient();

    await ensureAuthState(queryClient);

    expect(reads).toBe(1);
  });

  it("does not read again inside the stale window", async () => {
    // The router runs `defaultPreload: 'intent'`, so hovering a guarded link
    // runs its `beforeLoad`.
    const queryClient = new QueryClient();

    await ensureAuthState(queryClient);
    await ensureAuthState(queryClient);
    await ensureAuthState(queryClient);

    expect(reads).toBe(1);
  });

  it("reads again after an invalidation, with nothing observing the entry", async () => {
    const queryClient = new QueryClient();

    await ensureAuthState(queryClient);
    await invalidateSession(queryClient);
    await ensureAuthState(queryClient);

    expect(reads).toBe(2);
  });

  it("answers with the new visitor rather than the cached one", async () => {
    // The order `useSignInAction` performs: cookie set, entry invalidated, then
    // the router moves.
    const queryClient = new QueryClient();

    const before = await ensureAuthState(queryClient);
    expect(before.isAuthenticated).toBe(false);

    nextSession = signedIn;
    await invalidateSession(queryClient);

    const after = await ensureAuthState(queryClient);
    expect(after.isAuthenticated).toBe(true);
    expect(after.user?.id).toBe(42);
  });

  it("would not have, through a static-staleTime read", async () => {
    // The control: without it every assertion above would pass with `staleTime:
    // "static"`.
    const queryClient = new QueryClient();

    await queryClient.query({
      ...sessionQueryOptions(),
      staleTime: "static",
    });
    nextSession = signedIn;
    await invalidateSession(queryClient);

    const stale = await queryClient.query({
      ...sessionQueryOptions(),
      staleTime: "static",
    });

    expect(reads).toBe(1);
    expect(stale.user).toBeNull();
  });

  it("rejects rather than answering when the session cannot be read", async () => {
    // A guard must not be handed a stale answer during an outage, nor sign
    // anybody out.
    const queryClient = new QueryClient();

    nextFailure = new Error("the session could not be read");

    await expect(ensureAuthState(queryClient)).rejects.toThrow(
      "the session could not be read",
    );
  });
});
