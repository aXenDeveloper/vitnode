import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { SessionApi } from "../auth/session-api";

import { SESSION_QUERY_KEY } from "../auth/state";
import {
  isTermsAcceptanceRequired,
  isTermsGateOpenPath,
  termsAcceptHref,
  termsAwareDestination,
} from "./terms-gate";

const sessionWith = (status: "cleared" | "inactive" | "required") =>
  ({ legal: { terms: { status } }, user: { id: 1 } }) as unknown as SessionApi;

describe("isTermsGateOpenPath", () => {
  it.each([
    ["/terms", true],
    ["/terms/accept", true],
    ["/terms/versions/3/changes", true],
    ["/privacy", true],
    ["/settings/privacy", true],
    ["/settings/devices", true],
    ["/settings/legal", true],
    ["/", false],
    ["/termsandconditions", false],
    ["/settings", false],
    ["/settings/profile", false],
    ["/forum/topics/new", false],
  ])("%s -> %s", (pathname, open) => {
    expect(isTermsGateOpenPath(pathname)).toBe(open);
  });
});

describe("isTermsAcceptanceRequired", () => {
  it.each([
    [sessionWith("required"), true],
    [sessionWith("cleared"), false],
    [sessionWith("inactive"), false],
    [{ user: null }, false],
    [undefined, false],
  ])("reads %o as %s", (session, expected) => {
    expect(isTermsAcceptanceRequired(session)).toBe(expected);
  });
});

describe("termsAcceptHref", () => {
  it.each([
    [undefined, "/terms/accept"],
    ["", "/terms/accept"],
    [
      "/forum/topics?page=2#reply",
      "/terms/accept?returnTo=%2Fforum%2Ftopics%3Fpage%3D2%23reply",
    ],
  ])("resumes at %s", (returnTo, href) => {
    expect(termsAcceptHref(returnTo)).toBe(href);
  });
});

describe("termsAwareDestination", () => {
  const clientWith = (session: SessionApi) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(SESSION_QUERY_KEY, session);

    return queryClient;
  };

  it("sends a member with outstanding Terms to the acceptance screen first", async () => {
    expect(
      await termsAwareDestination(
        clientWith(sessionWith("required")),
        "/forum?tab=new",
      ),
    ).toBe("/terms/accept?returnTo=%2Fforum%3Ftab%3Dnew");
  });

  it.each([
    [
      "an open page, ignoring its query string",
      "required",
      "/settings/privacy?tab=export",
    ],
    ["a cleared member", "cleared", "/forum"],
  ] as const)(
    "goes straight on for %s",
    async (_label, status, destination) => {
      expect(
        await termsAwareDestination(
          clientWith(sessionWith(status)),
          destination,
        ),
      ).toBe(destination);
    },
  );
});
