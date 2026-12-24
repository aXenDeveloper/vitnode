import { describe, expect, it } from "vitest";

import { ADMIN_QUERY_ROOT } from "@/views/admin/table/query";
import {
  cronQueryKey,
  cronQueryRoot,
} from "@/views/admin/views/core/advanced/cron/cron-query";
import {
  queueQueryKey,
  queueQueryRoot,
} from "@/views/admin/views/core/advanced/queue/queue-query";
import { searchIndexQueryKey } from "@/views/admin/views/core/advanced/search/search-index-query";
import { dashboardLayoutQueryKey } from "@/views/admin/views/core/dashboard/widgets/layout-query";
import {
  debugLogsQueryKey,
  debugLogsQueryRoot,
  debugQueueQueryKey,
} from "@/views/admin/views/core/debug/debug-query";
import {
  adminFilesQueryKey,
  adminFilesQueryRoot,
} from "@/views/admin/views/core/system/files/files-query";
import { integrationsQueryKey } from "@/views/admin/views/core/system/integrations/integrations-query";
import { notificationsAdminQueryRoot } from "@/views/admin/views/core/system/notifications/notifications-query";

import { ADMIN_SESSION_QUERY_KEY } from "./state";

/** Query's own rule: is `key` inside the family `prefix` names? */
const isUnder = (
  key: readonly unknown[],
  prefix: readonly unknown[],
): boolean => prefix.every((segment, index) => key[index] === segment);

const ADMIN_ID = 7;

const ROOTS = {
  cron: cronQueryRoot,
  dashboard: dashboardLayoutQueryKey(ADMIN_ID),
  "debug-logs": debugLogsQueryRoot,
  "debug-queue": debugQueueQueryKey,
  files: adminFilesQueryRoot,
  integrations: integrationsQueryKey,
  notifications: notificationsAdminQueryRoot,
  queue: queueQueryRoot,
  "search-index": searchIndexQueryKey,
};

describe("every screen hangs off the panel's one prefix", () => {
  it("gives each screen a root of its own", () => {
    const roots = Object.values(ROOTS).map(root => JSON.stringify(root));

    expect(new Set(roots).size).toBe(roots.length);
  });

  it("keeps no screen inside another", () => {
    // A root that were a prefix of a second screen's would make one screen's
    // invalidation silently refetch the other's.
    for (const [name, root] of Object.entries(ROOTS)) {
      for (const [otherName, other] of Object.entries(ROOTS)) {
        if (name === otherName) continue;

        expect(isUnder(other, root), `${otherName} under ${name}`).toBe(false);
      }
    }
  });
});

/**
 * The dashboard entry belongs to a person rather than to the installation. With
 * `refetchOnMount: false`, a shared entry would render one administrator's
 * board to another, and a save would write the first one's widget ids into the
 * second one's row.
 *
 * Removal on sign-out does not cover an identity that changes in another tab.
 */
describe("the dashboard is partitioned by administrator", () => {
  it("gives two administrators two different entries", () => {
    expect(JSON.stringify(dashboardLayoutQueryKey(1))).not.toBe(
      JSON.stringify(dashboardLayoutQueryKey(2)),
    );
  });

  it("carries the id, so neither can address the other's", () => {
    expect(dashboardLayoutQueryKey(ADMIN_ID)).toContain(ADMIN_ID);
  });

  it("keeps a denied read out of every administrator's entry", () => {
    // The key a read with no granted session uses must collide with nobody.
    expect(JSON.stringify(dashboardLayoutQueryKey(null))).not.toBe(
      JSON.stringify(dashboardLayoutQueryKey(ADMIN_ID)),
    );
  });

  it("stays inside the panel's prefix, so a sign-out still drops it", () => {
    // Partitioning is the second mechanism, not a replacement for the first.
    expect(isUnder(dashboardLayoutQueryKey(ADMIN_ID), ADMIN_QUERY_ROOT)).toBe(
      true,
    );
    expect(isUnder(dashboardLayoutQueryKey(null), ADMIN_QUERY_ROOT)).toBe(true);
  });
});

describe("the admin session is not a screen", () => {
  it("is outside the panel's prefix", () => {
    // `"admin"` and `"admin-session"` are different second segments, which is
    // what stops a screen's invalidation touching the permission set.
    expect(isUnder(ADMIN_SESSION_QUERY_KEY, ADMIN_QUERY_ROOT)).toBe(false);
  });
});

describe("a paged screen's key is its normalised request", () => {
  it("puts the parameters under the screen's root", () => {
    const params = { first: "10", orderBy: "lastRun" } as const;

    expect(cronQueryKey(params)).toEqual([...cronQueryRoot, params]);
    expect(isUnder(cronQueryKey(params), cronQueryRoot)).toBe(true);
  });

  it.each([
    ["cron", cronQueryKey, cronQueryRoot],
    ["queue", queueQueryKey, queueQueryRoot],
    ["files", adminFilesQueryKey, adminFilesQueryRoot],
    ["debug logs", debugLogsQueryKey, debugLogsQueryRoot],
  ] as const)("keeps %s's pages inside its own family", (_name, key, root) => {
    expect(isUnder(key({ first: "10" }), root)).toBe(true);
    expect(isUnder(key({ first: "25" }), root)).toBe(true);
  });

  it("distinguishes two requests that differ only in a filter", () => {
    // Two filters are two different sets of rows, so they have to be two
    // entries. Query hashes keys structurally, so comparing the serialised key
    // is what it will actually compare.
    expect(JSON.stringify(queueQueryKey({ first: "10" }))).not.toBe(
      JSON.stringify(queueQueryKey({ first: "10", status: "failed" })),
    );
  });
});
