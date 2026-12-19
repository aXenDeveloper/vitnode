import { describe, expect, it } from "vitest";

import type { AnnouncementInput } from "./const";

import {
  deriveAnnouncementStatus,
  isAnnouncementPathAllowed,
  isInternalAnnouncementHref,
  isMaterialAnnouncementChange,
  nextAnnouncementTransition,
} from "./const";
import { zodAnnouncementInput } from "./schema";

const at = (iso: string) => new Date(iso);
const START = at("2026-12-20T10:00:00.000Z");
const END = at("2026-12-20T12:00:00.000Z");
const published = {
  archivedAt: null,
  endsAt: END,
  pausedAt: null,
  publishedAt: at("2026-12-19T00:00:00.000Z"),
  startsAt: START,
};

describe("deriveAnnouncementStatus", () => {
  it.each([
    [
      "one millisecond before the start",
      "2026-12-20T09:59:59.999Z",
      "scheduled",
    ],
    ["exactly at the start (inclusive)", "2026-12-20T10:00:00.000Z", "live"],
    ["one millisecond before the end", "2026-12-20T11:59:59.999Z", "live"],
    ["exactly at the end (exclusive)", "2026-12-20T12:00:00.000Z", "expired"],
  ] as const)("is %s → %s", (_, now, status) => {
    expect(deriveAnnouncementStatus(published, at(now))).toBe(status);
  });

  it("orders archived over paused over draft over the window", () => {
    const now = at("2026-12-20T11:00:00.000Z");
    expect(
      deriveAnnouncementStatus(
        { ...published, archivedAt: now, pausedAt: now },
        now,
      ),
    ).toBe("archived");
    expect(deriveAnnouncementStatus({ ...published, pausedAt: now }, now)).toBe(
      "paused",
    );
    expect(
      deriveAnnouncementStatus({ ...published, publishedAt: null }, now),
    ).toBe("draft");
  });

  it("stays live without an end", () => {
    expect(
      deriveAnnouncementStatus(
        { ...published, endsAt: null },
        at("2099-01-01T00:00:00.000Z"),
      ),
    ).toBe("live");
  });
});

describe("nextAnnouncementTransition", () => {
  it.each([
    ["scheduled → its start", "2026-12-20T09:00:00.000Z", START],
    ["live → its end", "2026-12-20T11:00:00.000Z", END],
    ["expired → nothing", "2026-12-20T13:00:00.000Z", null],
  ] as const)("%s", (_, now, expected) => {
    expect(nextAnnouncementTransition(published, at(now))).toEqual(expected);
  });
});

describe("isInternalAnnouncementHref", () => {
  it.each([
    ["/forum/rules", true],
    ["/forum/espresso?sort=new#top", true],
    ["https://example.com", false],
    ["//evil.example/path", false],
    ["javascript:alert(1)", false],
    ["/\\evil.example", false],
    ["/forum\nrules", false],
    ["forum/rules", false],
    ["", false],
    [`/${"a".repeat(500)}`, false],
  ])("%s → %s", (href, expected) => {
    expect(isInternalAnnouncementHref(href)).toBe(expected);
  });
});

describe("isAnnouncementPathAllowed", () => {
  it.each([
    ["/", true],
    ["/forum/espresso", true],
    ["/admin", false],
    ["/admin/core/users", false],
    ["/modcp/announcements", false],
    ["/login/reset-password", false],
    ["/terms/accept", false],
    ["/terms", true],
    ["/two-factor/setup", false],
    ["/administrators-guide", true],
  ])("%s → %s", (path, expected) => {
    expect(isAnnouncementPathAllowed(path)).toBe(expected);
  });
});

const input = (overrides: Partial<AnnouncementInput> = {}) => ({
  audience: "everyone" as const,
  body: [],
  ctaHref: null,
  ctaLabel: [],
  dismissible: true,
  endsAt: null,
  placement: "site" as const,
  priority: 0,
  roleIds: [],
  startsAt: null,
  targets: [],
  title: [{ languageCode: "en", value: "Maintenance" }],
  tone: "info" as const,
  ...overrides,
});

const forum = (resourceId: string) => ({
  family: "forum.forums",
  includeDescendants: false,
  resourceId,
});

describe("zodAnnouncementInput", () => {
  const issues = (value: unknown) => {
    const result = zodAnnouncementInput.safeParse(value);

    return result.success
      ? []
      : result.error.issues.map(issue => issue.message);
  };

  it("accepts a minimal site-wide notice", () => {
    expect(issues(input())).toEqual([]);
  });

  it.each([
    [
      "an empty scoped selection, never widened to the site",
      input({ placement: "scoped" }),
      "targets_required",
    ],
    [
      "targets on a site-wide notice",
      input({ targets: [forum("5")] }),
      "site_has_no_targets",
    ],
    [
      "the same target twice",
      input({ placement: "scoped", targets: [forum("5"), forum("5")] }),
      "duplicate_target",
    ],
    [
      "an end at the start",
      input({ endsAt: START.toISOString(), startsAt: START.toISOString() }),
      "ends_before_start",
    ],
    [
      "a link without a label",
      input({ ctaHref: "/forum" }),
      "cta_label_required",
    ],
    [
      "a role audience without roles",
      input({ audience: "roles" }),
      "roles_required",
    ],
    [
      "a title in no language",
      input({ title: [{ languageCode: "en", value: " " }] }),
      "title_required",
    ],
    [
      "an external link",
      input({
        ctaHref: "https://example.com",
        ctaLabel: [{ languageCode: "en", value: "Go" }],
      }),
      "invalid_cta_href",
    ],
  ])("refuses %s", (_, value, message) => {
    expect(issues(value)).toContain(message);
  });
});

describe("isMaterialAnnouncementChange", () => {
  const base = input();

  it.each([
    [
      "the title",
      { title: [{ languageCode: "en", value: "Maintenance tonight" }] },
      true,
    ],
    ["the link", { ctaHref: "/forum" }, true],
    ["the tone", { tone: "warning" as const }, true],
    [
      "a new translation",
      { title: [...base.title, { languageCode: "pl", value: "Przerwa" }] },
      true,
    ],
    [
      "only whitespace around the copy",
      { title: [{ languageCode: "en", value: " Maintenance " }] },
      false,
    ],
    [
      "the schedule",
      { endsAt: END.toISOString(), startsAt: START.toISOString() },
      false,
    ],
    [
      "priority and audience",
      { audience: "members" as const, priority: 50 },
      false,
    ],
    [
      "placement",
      { placement: "scoped" as const, targets: [forum("5")] },
      false,
    ],
  ])("changing %s is material: %s", (_, change, expected) => {
    expect(isMaterialAnnouncementChange(base, { ...base, ...change })).toBe(
      expected,
    );
  });
});
