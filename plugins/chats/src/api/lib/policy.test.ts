import { describe, expect, it } from "vitest";

import type { WriteFacts } from "./policy";

import {
  directBlock,
  isInQuietHours,
  sharesReceipts,
  startDecision,
  statusFor,
  writeBlock,
} from "./policy";

const PAIR = {
  isBlocked: false,
  isPeerReachable: true,
  peerAllowsDirect: true,
  viewerAllowsDirect: true,
};
const START = {
  ...PAIR,
  audience: "members" as const,
  isInAudience: true,
  peerAllowsRequests: true,
};
const WRITE: WriteFacts = {
  hasGrant: true,
  isReadOnly: false,
  isRestricted: false,
  isSilenced: false,
  kind: "direct",
  pair: PAIR,
  status: "open",
  viewerStarted: true,
};

/** Everything about the other member that must look the same from outside. */
const PRIVATE_REASONS = [
  ["a block, whoever made it", { isBlocked: true }],
  ["an account that is gone or on hold", { isPeerReachable: false }],
  ["private messages turned off", { peerAllowsDirect: false }],
] as const;

describe("directBlock", () => {
  it.each(PRIVATE_REASONS)("never tells %s apart", (_, facts) => {
    expect(directBlock({ ...PAIR, ...facts })).toBe("unavailable");
  });

  it("names the viewer's own switch even when something else stands in the way", () => {
    expect(
      directBlock({ ...PAIR, isBlocked: true, viewerAllowsDirect: false }),
    ).toBe("direct_off");
  });

  it("lets two members who allow it write", () => {
    expect(directBlock(PAIR)).toBeNull();
  });
});

describe("startDecision", () => {
  it.each(PRIVATE_REASONS)(
    "puts %s before an audience that would let them in",
    (_, facts) => {
      expect(startDecision({ ...START, ...facts })).toBe("unavailable");
    },
  );

  it.each([
    ["members", true, true, "direct"],
    ["following", true, false, "direct"],
    ["following", false, true, "request"],
    ["following", false, false, "unavailable"],
    ["mutual", false, true, "request"],
    ["roles", false, false, "unavailable"],
    // "Nobody" means it: not even a request.
    ["nobody", false, true, "unavailable"],
  ] as const)(
    "for %s, in it: %s, requests: %s → %s",
    (audience, isInAudience, peerAllowsRequests, decision) => {
      expect(
        startDecision({ ...START, audience, isInAudience, peerAllowsRequests }),
      ).toBe(decision);
    },
  );
});

describe("statusFor", () => {
  const now = new Date("2026-02-01T00:00:00Z");
  const waiting = new Date("2026-02-05T00:00:00Z");
  const over = new Date("2026-01-31T00:00:00Z");
  const of = (
    status: "closed" | "declined" | "open" | "request",
    requestExpiresAt: Date | null,
    viewerId: number,
    closedById: null | number = null,
  ) =>
    statusFor(
      { closedById, initiatorId: 1, requestExpiresAt, status },
      viewerId,
      now,
    );

  it("hides a decline from whoever sent the request", () => {
    expect(of("declined", waiting, 1)).toBe("request");
    expect(of("declined", over, 1)).toBe("closed");
    expect(of("declined", waiting, 2)).toBe("declined");
  });

  it("closes a request nobody answered for both sides", () => {
    expect(of("request", waiting, 2)).toBe("request");
    expect(of("request", over, 1)).toBe("closed");
    expect(of("request", over, 2)).toBe("closed");
  });

  it("closes a request its sender took back, declined or not", () => {
    expect(of("request", waiting, 1, 1)).toBe("closed");
    expect(of("request", waiting, 2, 1)).toBe("closed");
    expect(of("declined", waiting, 1, 1)).toBe("closed");
    expect(of("declined", waiting, 2, 1)).toBe("declined");
  });

  it("ignores an old expiry date once the conversation is open", () => {
    expect(of("open", over, 1)).toBe("open");
  });
});

describe("writeBlock", () => {
  it.each<[string, Partial<WriteFacts>, null | string]>([
    ["everything in order", {}, null],
    ["a restricted account", { isRestricted: true }, "restricted"],
    ["a role without chats", { hasGrant: false }, "not_allowed"],
    ["the pair", { pair: { ...PAIR, isBlocked: true } }, "unavailable"],
    ["their own open request", { status: "request" }, "request_pending"],
    [
      "a block on their own open request, which must not show",
      { pair: { ...PAIR, isBlocked: true }, status: "request" },
      "request_pending",
    ],
    [
      "a request to them",
      { status: "request", viewerStarted: false },
      "request_received",
    ],
    ["a request they declined", { status: "declined" }, "declined"],
    ["a closed conversation", { status: "closed" }, "closed"],
    [
      "a block on a closed one",
      { pair: { ...PAIR, isBlocked: true }, status: "closed" },
      "unavailable",
    ],
    [
      "a silence in the global chat",
      { isReadOnly: true, isSilenced: true, kind: "global", pair: null },
      "silenced",
    ],
    [
      "a read-only global chat",
      { isReadOnly: true, kind: "global", pair: null },
      "read_only",
    ],
    [
      "global switches in a group",
      { isReadOnly: true, isSilenced: true, kind: "group", pair: null },
      null,
    ],
  ])("answers for %s", (_, facts, expected) => {
    expect(writeBlock({ ...WRITE, ...facts })).toBe(expected);
  });
});

describe("sharesReceipts", () => {
  it.each([
    [{}, true],
    [{ viewerShares: false }, false],
    [{ peerShares: false }, false],
    [{ isHidden: true }, false],
    [{ isGlobal: true }, false],
  ])("with %o is %s", (facts, expected) => {
    expect(
      sharesReceipts({
        isGlobal: false,
        isHidden: false,
        peerShares: true,
        viewerShares: true,
        ...facts,
      }),
    ).toBe(expected);
  });
});

describe("isInQuietHours", () => {
  it.each([
    [22 * 60, 7 * 60, 23 * 60, true],
    [22 * 60, 7 * 60, 7 * 60 - 1, true],
    [22 * 60, 7 * 60, 7 * 60, false],
    [9 * 60, 17 * 60, 9 * 60, true],
    [9 * 60, 17 * 60, 17 * 60, false],
    [600, 600, 600, false],
  ])("from %i to %i at %i is %s", (from, to, minute, expected) => {
    expect(isInQuietHours(minute, { from, to })).toBe(expected);
  });
});
