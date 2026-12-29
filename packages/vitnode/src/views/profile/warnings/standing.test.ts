import type { SanctionType } from "@vitnode/api/lib/moderation/warnings";

import { describe, expect, it } from "vitest";

import { activeSanctionOf, standingFromModcp } from "./standing";

type Data = Parameters<typeof standingFromModcp>[0];

const SOON = "2026-12-24T12:00:00.000Z";
const LATER = "2026-12-31T12:00:00.000Z";

let ids = 0;
const sanction = (
  type: SanctionType,
  endsAt: null | string,
  active = true,
) => ({
  active,
  endsAt,
  id: ++ids,
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
  source: "manual",
  startsAt: "2026-12-01T12:00:00.000Z",
  threshold: null,
  type,
  warningId: null,
});

const standingOf = ({
  account = [],
  inherited = [],
}: {
  account?: ReturnType<typeof sanction>[];
  inherited?: ReturnType<typeof sanction>[];
}) =>
  standingFromModcp({
    activePoints: 0,
    hiddenWarnings: 0,
    inherited,
    permissions: { revoke: true, sanction: true, warn: true },
    sanctions: account,
    user: { id: 7 },
    warnings: [],
  } as unknown as Data);

describe("what restricts a member now", () => {
  it("is one entry per type, strongest first, with the latest end of both sources", () => {
    const { restrictions } = standingOf({
      account: [
        sanction("content_approval", SOON),
        sanction("posting_restriction", SOON),
        sanction("suspension", null, false),
      ],
      inherited: [
        sanction("content_approval", null),
        sanction("posting_restriction", LATER),
      ],
    });

    expect(restrictions).toEqual([
      {
        endsAt: new Date(LATER),
        fromRole: false,
        type: "posting_restriction",
      },
      { endsAt: null, fromRole: false, type: "content_approval" },
    ]);
  });

  it("offers to lift only what is on the account", () => {
    const standing = standingOf({
      account: [sanction("content_approval", SOON)],
      inherited: [sanction("suspension", null)],
    });

    expect(standing.restrictions[0]).toEqual({
      endsAt: null,
      fromRole: true,
      type: "suspension",
    });
    expect(activeSanctionOf(standing)?.type).toBe("content_approval");
  });
});
