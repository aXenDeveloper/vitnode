import { describe, expect, it } from "vitest";

import type { AnnouncementCandidate } from "./delivery";

import {
  announcementSpecificity,
  isInAnnouncementAudience,
  pickAnnouncementText,
  rankAnnouncements,
} from "./delivery";

const FAMILY = "forum.forums";
// Espresso (5) inside Brewing (4).
const ESPRESSO_PAGE = { chain: ["5", "4"], family: FAMILY };

const target = (resourceId: string, includeDescendants = false) => ({
  family: FAMILY,
  includeDescendants,
  resourceId,
});

describe("announcementSpecificity", () => {
  it.each([
    [
      "a site-wide notice",
      { placement: "site" as const, targets: [] },
      ESPRESSO_PAGE,
      0,
    ],
    [
      "the page's own forum",
      { placement: "scoped" as const, targets: [target("5")] },
      ESPRESSO_PAGE,
      1000,
    ],
    [
      "the parent with its subtree",
      { placement: "scoped" as const, targets: [target("4", true)] },
      ESPRESSO_PAGE,
      999,
    ],
    [
      "the parent alone",
      { placement: "scoped" as const, targets: [target("4")] },
      ESPRESSO_PAGE,
      -1,
    ],
    [
      "another forum",
      { placement: "scoped" as const, targets: [target("9", true)] },
      ESPRESSO_PAGE,
      -1,
    ],
    [
      "another family with the same id",
      {
        placement: "scoped" as const,
        targets: [{ ...target("5"), family: "blog.category" }],
      },
      ESPRESSO_PAGE,
      -1,
    ],
    [
      "a scoped notice on a page with no verified resource",
      { placement: "scoped" as const, targets: [target("5")] },
      null,
      -1,
    ],
  ])("%s → %d", (_, candidate, page, expected) => {
    expect(announcementSpecificity(candidate, page)).toBe(expected);
  });
});

describe("isInAnnouncementAudience", () => {
  const guest = { roleIds: [], userId: null };
  const member = { roleIds: [3, 7], userId: 12 };

  it.each([
    ["everyone", [], guest, true],
    ["everyone", [], member, true],
    ["guests", [], guest, true],
    ["guests", [], member, false],
    ["members", [], guest, false],
    ["members", [], member, true],
    ["roles", [7], member, true],
    ["roles", [8], member, false],
    // A guest never matches a role list, even one naming the guest role.
    ["roles", [1], { roleIds: [1], userId: null }, false],
  ] as const)("%s %j for %j → %s", (audience, roleIds, viewer, expected) => {
    expect(
      isInAnnouncementAudience({ audience, roleIds: [...roleIds] }, viewer),
    ).toBe(expected);
  });
});

describe("rankAnnouncements", () => {
  const candidate = (
    id: number,
    specificity: number,
    priority: number,
    startsAt: string,
  ) => ({
    id,
    priority,
    specificity,
    startsAt: new Date(startsAt),
  });

  it("puts the most specific first, then priority, newest start and id", () => {
    const site = candidate(1, 0, 100, "2026-12-01T00:00:00Z");
    const parentForum = candidate(2, 999, 50, "2026-12-01T00:00:00Z");
    const ownForumLow = candidate(3, 1000, 0, "2026-12-01T00:00:00Z");
    const ownForumHigh = candidate(4, 1000, 10, "2026-11-01T00:00:00Z");
    const ownForumHighNewer = candidate(5, 1000, 10, "2026-12-02T00:00:00Z");
    const tie = candidate(6, 1000, 10, "2026-12-02T00:00:00Z");

    expect(
      rankAnnouncements<
        Pick<AnnouncementCandidate, "id" | "priority" | "startsAt">
      >([
        site,
        parentForum,
        ownForumLow,
        ownForumHigh,
        ownForumHighNewer,
        tie,
      ]).map(item => item.id),
    ).toEqual([6, 5, 4, 3, 2, 1]);
  });
});

describe("pickAnnouncementText", () => {
  const value = [
    { languageCode: "en", value: "Maintenance" },
    { languageCode: "pl", value: " " },
    { languageCode: "de", value: "Wartung" },
  ];

  it.each([
    ["the requested language", "de", "Wartung"],
    ["the default language when the translation is blank", "pl", "Maintenance"],
    ["the default language when there is no translation", "fr", "Maintenance"],
  ])("uses %s", (_, locale, expected) => {
    expect(pickAnnouncementText(value, locale, "en")).toBe(expected);
  });

  it("falls back to any filled language, then to nothing", () => {
    expect(
      pickAnnouncementText(
        [{ languageCode: "de", value: "Wartung" }],
        "pl",
        "en",
      ),
    ).toBe("Wartung");
    expect(pickAnnouncementText([], "en", "en")).toBe("");
  });
});
