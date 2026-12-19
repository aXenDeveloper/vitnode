import type { Context } from "hono";

import { beforeEach, describe, expect, it } from "vitest";

import type { PermissionsStaffArgs } from "../permission-staff";
import type { AnnouncementActor } from "./access";
import type { AnnouncementInput } from "./const";
import type {
  AnnouncementPlacementResource,
  RegisteredAnnouncementPlacement,
} from "./placements";

import {
  core_announcements,
  core_announcements_dismissals,
} from "../../database/announcements";
import { core_users } from "../../database/users";
import { createTestCache } from "../../tests/cache";
import { createMemoryDb } from "../../tests/memory-db";
import { grantStaffPermissions } from "../../tests/staff-permissions";
import { deliverAnnouncements } from "./delivery";
import { defineAnnouncementPlacement } from "./placements";
import {
  changeAnnouncementStatus,
  createAnnouncement,
  dismissAnnouncement,
  updateAnnouncement,
} from "./service";

const FAMILY = "forum.forums";
const PLUGIN = "@vitnode/forum";
const MODULE = "forum_forums";
const NOW = new Date("2026-12-20T10:00:00.000Z");

const RESOURCES: AnnouncementPlacementResource[] = [
  { chain: ["4"], context: [], hasChildren: true, id: "4", label: "Brewing" },
  {
    chain: ["5", "4"],
    context: ["Brewing"],
    hasChildren: false,
    id: "5",
    label: "Espresso",
  },
  {
    chain: ["6", "4"],
    context: ["Brewing"],
    hasChildren: false,
    id: "6",
    label: "Pour-over",
  },
  {
    chain: ["8"],
    context: [],
    hasChildren: false,
    id: "8",
    label: "Members lounge",
  },
];
/** Forum 8 is hidden from guests: the viewer check is the placement's. */
const forumPlacement = (hiddenForGuests = new Set(["8"])) =>
  ({
    definition: defineAnnouncementPlacement({
      find: async (_, ids) =>
        await Promise.resolve(RESOURCES.filter(item => ids.includes(item.id))),
      hierarchical: true,
      id: FAMILY,
      label: "forums",
      list: async () => await Promise.resolve(RESOURCES),
      permissionModule: MODULE,
      resolveViewer: async (c, id) =>
        await Promise.resolve(
          !c.get("user") && hiddenForGuests.has(id)
            ? null
            : (RESOURCES.find(item => item.id === id)?.chain ?? null),
        ),
    }),
    pluginId: PLUGIN,
  }) satisfies RegisteredAnnouncementPlacement;

const scoped = (permission: string, ids: string[]): PermissionsStaffArgs => ({
  module: MODULE,
  permission,
  plugin: PLUGIN,
  scope: { family: FAMILY, ids, mode: "selected" },
});
const site = (permission: string): PermissionsStaffArgs => ({
  module: "announcements",
  permission,
  plugin: "@vitnode/core",
});

const ADMIN = { id: 1, roleId: 1 };
const ESPRESSO_MOD = { id: 2, roleId: 5 };
const EDITOR = { id: 3, roleId: 5 };
const MEMBER = { id: 4, roleId: 6 };

const ESPRESSO_GRANTS = [
  scoped("can_view_announcements", ["5"]),
  scoped("can_manage_announcements", ["5"]),
  scoped("can_publish_announcements", ["5"]),
  scoped("can_archive_announcements", ["5"]),
];

let world: ReturnType<typeof createMemoryDb>;
let cache: ReturnType<typeof createTestCache>;
let events: { name: string; payload: unknown }[];
let placements: RegisteredAnnouncementPlacement[];

const contextFor = (user: null | { id: number; roleId: number }): Context => {
  const values: Record<string, unknown> = {
    cache,
    core: {
      announcements: { placements },
      i18n: { defaultLocale: "en" },
      permissionStaff: [],
    },
    db: world.db,
    events: {
      emit: async (definition: { name: string }, payload: unknown) => {
        events.push({ name: definition.name, payload });
        await Promise.resolve();
      },
    },
    log: { warn: async () => await Promise.resolve() },
    user,
  };

  return {
    get: (key: string) => values[key],
    req: { header: () => undefined },
    set: (key: string, value: unknown) => {
      values[key] = value;
    },
  } as unknown as Context;
};

const actorOf = async (
  user: { id: number; roleId: number },
  permissions: "root" | PermissionsStaffArgs[],
): Promise<AnnouncementActor> => {
  const set =
    permissions === "root"
      ? { permissions: [], root: true, staff: true }
      : { permissions, root: false, staff: true };
  await grantStaffPermissions(cache, {
    permissions: set,
    type: "moderator",
    userId: user.id,
  });

  return { set, user };
};

const input = (
  overrides: Partial<AnnouncementInput> = {},
): AnnouncementInput => ({
  audience: "everyone",
  body: [{ languageCode: "en", value: "Bring your grinder." }],
  ctaHref: null,
  ctaLabel: [],
  dismissible: true,
  endsAt: null,
  placement: "scoped",
  priority: 0,
  roleIds: [],
  startsAt: null,
  targets: [{ family: FAMILY, includeDescendants: false, resourceId: "5" }],
  title: [{ languageCode: "en", value: "Calibration night" }],
  tone: "info",
  ...overrides,
});

const okOf = <T>(result: { error: unknown } | { ok: T }): T => {
  if ("error" in result) throw new Error(JSON.stringify(result.error));

  return result.ok;
};

const deliver = async (
  user: null | { id: number; roleId: number },
  context: { family: null | string; resourceId: null | string },
  now = NOW,
  locale = "en",
) =>
  (
    await deliverAnnouncements(contextFor(user), {
      context: context as never,
      locale,
      now,
    })
  ).items.map(item => item.title);

const ESPRESSO = { family: FAMILY, resourceId: "5" };

beforeEach(async () => {
  world = createMemoryDb([
    [
      core_users,
      [ADMIN, ESPRESSO_MOD, EDITOR, MEMBER].map(user => ({
        ...user,
        email: `u${user.id}@example.test`,
        name: `User ${user.id}`,
        nameCode: `user-${user.id}`,
      })),
    ],
  ]);
  cache = createTestCache();
  events = [];
  placements = [forumPlacement()];
  await grantStaffPermissions(cache, {
    permissions: [
      site("can_view"),
      site("can_manage"),
      site("can_publish"),
      site("can_archive"),
    ],
    type: "moderator",
    userId: ADMIN.id,
  });
});

describe("createAnnouncement", () => {
  it("publishes in an assigned forum and fires after commit", async () => {
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    const record = okOf(
      await createAnnouncement(contextFor(ESPRESSO_MOD), actor, {
        input: input(),
        intent: "publish",
        now: NOW,
        requestKey: null,
      }),
    );

    expect(record.publishedAt).toEqual(NOW);
    expect(record.startsAt).toEqual(NOW);
    expect(events.map(event => event.name)).toEqual([
      "announcement.created",
      "announcement.status_changed",
    ]);
  });

  it.each([
    ["a different forum", "6", "announcement_scope_denied", 403],
    ["a deleted forum", "99", "announcement_unknown_target", 400],
  ])("refuses %s on the server", async (_, resourceId, code, status) => {
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    const result = await createAnnouncement(contextFor(ESPRESSO_MOD), actor, {
      input: input({
        targets: [{ family: FAMILY, includeDescendants: false, resourceId }],
      }),
      intent: "draft",
      now: NOW,
      requestKey: null,
    });

    expect(result).toMatchObject({ error: { code, status } });
    expect(world.rows(core_announcements)).toHaveLength(0);
  });

  it("refuses a site-wide notice to a scoped moderator", async () => {
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    const result = await createAnnouncement(contextFor(ESPRESSO_MOD), actor, {
      input: input({ placement: "site", targets: [] }),
      intent: "draft",
      now: NOW,
      requestKey: null,
    });

    expect(result).toMatchObject({
      error: { code: "announcement_scope_denied" },
    });
  });

  it("creates one row for a duplicate submit with the same request key", async () => {
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    const submit = async () =>
      okOf(
        await createAnnouncement(contextFor(ESPRESSO_MOD), actor, {
          input: input(),
          intent: "draft",
          now: NOW,
          requestKey: "form-key-12345678",
        }),
      ).id;

    expect(await submit()).toBe(await submit());
    expect(world.rows(core_announcements)).toHaveLength(1);
  });

  it("needs a future end to publish", async () => {
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    const result = await createAnnouncement(contextFor(ESPRESSO_MOD), actor, {
      input: input({
        endsAt: "2026-12-20T09:00:00.000Z",
        startsAt: "2026-12-20T08:00:00.000Z",
      }),
      intent: "publish",
      now: NOW,
      requestKey: null,
    });

    expect(result).toMatchObject({
      error: { code: "announcement_expired_needs_end" },
    });
  });
});

describe("updateAnnouncement", () => {
  const publishLive = async () => {
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);

    return okOf(
      await createAnnouncement(contextFor(ESPRESSO_MOD), actor, {
        input: input(),
        intent: "publish",
        now: NOW,
        requestKey: null,
      }),
    );
  };

  it("keeps an editor without publish rights from changing live copy", async () => {
    const live = await publishLive();
    const editor = await actorOf(EDITOR, [
      scoped("can_view_announcements", ["4:tree"]),
      scoped("can_manage_announcements", ["4:tree"]),
    ]);
    const result = await updateAnnouncement(contextFor(EDITOR), editor, {
      id: live.id,
      input: input({ title: [{ languageCode: "en", value: "Changed" }] }),
      intent: "draft",
      now: NOW,
      version: live.version,
    });

    expect(result).toMatchObject({
      error: { code: "announcement_publish_required", status: 403 },
    });
  });

  it("checks the new placement too when a notice moves out of scope", async () => {
    const live = await publishLive();
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    const result = await updateAnnouncement(contextFor(ESPRESSO_MOD), actor, {
      id: live.id,
      input: input({
        targets: [
          { family: FAMILY, includeDescendants: false, resourceId: "6" },
        ],
      }),
      intent: "draft",
      now: NOW,
      version: live.version,
    });

    expect(result).toMatchObject({
      error: {
        code: "announcement_scope_denied",
        denied: [{ resourceId: "6" }],
      },
    });
  });

  it("answers a stale version with a conflict and the live version", async () => {
    const live = await publishLive();
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    const edit = async (title: string) =>
      await updateAnnouncement(contextFor(ESPRESSO_MOD), actor, {
        id: live.id,
        input: input({ title: [{ languageCode: "en", value: title }] }),
        intent: "draft",
        now: NOW,
        version: live.version,
      });

    okOf(await edit("First"));
    expect(await edit("Second")).toMatchObject({
      error: {
        code: "announcement_conflict",
        currentVersion: live.version + 1,
      },
    });
  });

  it("bumps the content revision only on material edits", async () => {
    const live = await publishLive();
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    const priority = okOf(
      await updateAnnouncement(contextFor(ESPRESSO_MOD), actor, {
        id: live.id,
        input: input({ priority: 40 }),
        intent: "draft",
        now: NOW,
        version: live.version,
      }),
    );
    expect(priority.contentRevision).toBe(1);

    const copy = okOf(
      await updateAnnouncement(contextFor(ESPRESSO_MOD), actor, {
        id: live.id,
        input: input({ priority: 40, tone: "warning" }),
        intent: "draft",
        now: NOW,
        version: priority.version,
      }),
    );
    expect(copy.contentRevision).toBe(2);
  });

  it("leaves an archived notice read-only and drops its dismissals", async () => {
    const live = await publishLive();
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    okOf(
      await dismissAnnouncement(contextFor(MEMBER), {
        contentRevision: 1,
        id: live.id,
        userId: MEMBER.id,
      }),
    );
    const archived = okOf(
      await changeAnnouncementStatus(contextFor(ESPRESSO_MOD), actor, {
        action: "archive",
        id: live.id,
        now: NOW,
        version: live.version,
      }),
    );

    expect(world.rows(core_announcements_dismissals)).toHaveLength(0);
    expect(
      await updateAnnouncement(contextFor(ESPRESSO_MOD), actor, {
        id: live.id,
        input: input(),
        intent: "draft",
        now: NOW,
        version: archived.version,
      }),
    ).toMatchObject({ error: { code: "announcement_archived" } });
  });
});

describe("changeAnnouncementStatus", () => {
  it("hides on pause and needs a new end to resume after expiry", async () => {
    const actor = await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS);
    const live = okOf(
      await createAnnouncement(contextFor(ESPRESSO_MOD), actor, {
        input: input({ endsAt: "2026-12-21T10:00:00.000Z" }),
        intent: "publish",
        now: NOW,
        requestKey: null,
      }),
    );
    const paused = okOf(
      await changeAnnouncementStatus(contextFor(ESPRESSO_MOD), actor, {
        action: "pause",
        id: live.id,
        now: NOW,
        version: live.version,
      }),
    );
    expect(await deliver(null, ESPRESSO)).toEqual([]);

    const later = new Date("2026-12-22T00:00:00.000Z");
    const resume = async (endsAt?: string) =>
      await changeAnnouncementStatus(contextFor(ESPRESSO_MOD), actor, {
        action: "resume",
        endsAt,
        id: live.id,
        now: later,
        version: paused.version,
      });
    expect(await resume()).toMatchObject({
      error: { code: "announcement_expired_needs_end" },
    });
    okOf(await resume("2026-12-23T00:00:00.000Z"));
    expect(await deliver(null, ESPRESSO, later)).toEqual(["Calibration night"]);
  });
});

describe("deliverAnnouncements", () => {
  const publish = async (
    user: { id: number; roleId: number },
    grants: "root" | PermissionsStaffArgs[],
    overrides: Partial<AnnouncementInput>,
  ) =>
    okOf(
      await createAnnouncement(contextFor(user), await actorOf(user, grants), {
        input: input(overrides),
        intent: "publish",
        now: NOW,
        requestKey: null,
      }),
    );
  const siteGrants = [
    site("can_view"),
    site("can_manage"),
    site("can_publish"),
  ];
  const title = (value: string) => [{ languageCode: "en", value }];

  it("ranks the forum's own notice, then its parent's subtree, then the site", async () => {
    await publish(ADMIN, siteGrants, {
      placement: "site",
      priority: 100,
      targets: [],
      title: title("Site maintenance"),
    });
    await publish(ADMIN, "root", {
      priority: 50,
      targets: [{ family: FAMILY, includeDescendants: true, resourceId: "4" }],
      title: title("Brewing challenge"),
    });
    await publish(ESPRESSO_MOD, ESPRESSO_GRANTS, {
      title: title("Calibration night"),
    });

    expect(await deliver(null, ESPRESSO)).toEqual([
      "Calibration night",
      "Brewing challenge",
      "Site maintenance",
    ]);
    // Another forum, a removed plugin and an unknown forum never widen a
    // scoped notice to every page.
    expect(await deliver(null, { family: FAMILY, resourceId: "6" })).toEqual([
      "Brewing challenge",
      "Site maintenance",
    ]);
    placements = [];
    expect(await deliver(null, ESPRESSO)).toEqual(["Site maintenance"]);
    placements = [forumPlacement()];
    expect(await deliver(null, { family: FAMILY, resourceId: "99" })).toEqual([
      "Site maintenance",
    ]);
  });

  it("shows a scheduled notice from its start until its end, exclusive", async () => {
    await publish(ADMIN, siteGrants, {
      endsAt: "2026-12-20T12:00:00.000Z",
      placement: "site",
      startsAt: "2026-12-20T11:00:00.000Z",
      targets: [],
    });
    const site_ = { family: null, resourceId: null };

    expect(
      await deliver(null, site_, new Date("2026-12-20T10:59:59.999Z")),
    ).toEqual([]);
    expect(
      await deliver(null, site_, new Date("2026-12-20T11:00:00.000Z")),
    ).toHaveLength(1);
    expect(
      await deliver(null, site_, new Date("2026-12-20T11:59:59.999Z")),
    ).toHaveLength(1);
    expect(
      await deliver(null, site_, new Date("2026-12-20T12:00:00.000Z")),
    ).toEqual([]);
  });

  it("keeps a members-only notice from guests and a hidden forum's notice from those who cannot see it", async () => {
    await publish(ADMIN, siteGrants, {
      audience: "members",
      placement: "site",
      targets: [],
      title: title("Members only"),
    });
    await publish(ADMIN, "root", {
      targets: [{ family: FAMILY, includeDescendants: false, resourceId: "8" }],
      title: title("Lounge rules"),
    });
    const lounge = { family: FAMILY, resourceId: "8" };

    expect(await deliver(null, lounge)).toEqual([]);
    expect(await deliver(MEMBER, lounge)).toEqual([
      "Lounge rules",
      "Members only",
    ]);
  });

  it("falls back to the default language for a missing translation", async () => {
    await publish(ADMIN, siteGrants, {
      placement: "site",
      targets: [],
      title: [
        { languageCode: "en", value: "Maintenance" },
        { languageCode: "de", value: "Wartung" },
      ],
    });

    expect(
      await deliver(null, { family: null, resourceId: null }, NOW, "pl"),
    ).toEqual(["Maintenance"]);
  });

  it("stops showing a notice whose publisher lost the publish grant", async () => {
    await publish(ESPRESSO_MOD, ESPRESSO_GRANTS, {});
    expect(await deliver(null, ESPRESSO)).toHaveLength(1);

    await grantStaffPermissions(cache, {
      permissions: ESPRESSO_GRANTS.filter(
        grant => grant.permission !== "can_publish_announcements",
      ),
      type: "moderator",
      userId: ESPRESSO_MOD.id,
    });
    expect(await deliver(null, ESPRESSO)).toEqual([]);
  });

  it("hides a dismissed notice until a material edit, once", async () => {
    const live = await publish(ESPRESSO_MOD, ESPRESSO_GRANTS, {});
    okOf(
      await dismissAnnouncement(contextFor(MEMBER), {
        contentRevision: live.contentRevision,
        id: live.id,
        userId: MEMBER.id,
      }),
    );
    expect(await deliver(MEMBER, ESPRESSO)).toEqual([]);
    expect(await deliver(null, ESPRESSO)).toHaveLength(1);

    okOf(
      await updateAnnouncement(
        contextFor(ESPRESSO_MOD),
        await actorOf(ESPRESSO_MOD, ESPRESSO_GRANTS),
        {
          id: live.id,
          input: input({ title: title("Calibration night - new time") }),
          intent: "draft",
          now: NOW,
          version: live.version,
        },
      ),
    );
    expect(await deliver(MEMBER, ESPRESSO)).toEqual([
      "Calibration night - new time",
    ]);
  });

  it("refuses to dismiss a notice that is not dismissible", async () => {
    const live = await publish(ESPRESSO_MOD, ESPRESSO_GRANTS, {
      dismissible: false,
    });
    expect(
      await dismissAnnouncement(contextFor(MEMBER), {
        contentRevision: 1,
        id: live.id,
        userId: MEMBER.id,
      }),
    ).toMatchObject({ error: { code: "announcement_not_dismissible" } });
  });
});
