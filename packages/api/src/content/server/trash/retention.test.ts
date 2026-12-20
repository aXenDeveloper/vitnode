import type { Context } from "hono";

import { describe, expect, it } from "vitest";

import { core_content_trash } from "@/database/content-trash";
import { createMemoryDb } from "@/tests/memory-db";

import { CONTENT_TRASH_CODES } from "../../trash-codes";
import { purgeExpiredContentTrash } from "./retention";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2027-01-20T12:00:00.000Z");

const entry = (id: number, overrides: Record<string, unknown>) => ({
  containerDefinitionId: null,
  containerId: null,
  contentTypeId: "gallery.photo",
  expiresAt: new Date(NOW.getTime() - DAY),
  id,
  itemId: String(id),
  operationId: `00000000-0000-4000-8000-00000000000${id}`,
  parentContentTypeId: null,
  parentItemId: null,
  pluginId: "@vitnode/gallery",
  priorState: { closed: false, hidden: false, status: "published" },
  purgeAttempts: 0,
  purgeError: null,
  purgeFailedAt: null,
  purgeStartedAt: null,
  reason: null,
  title: `Photo ${id}`,
  trashedAt: new Date(NOW.getTime() - 31 * DAY),
  trashedBy: null,
  ...overrides,
});

const run = async (rows: Record<string, unknown>[]) => {
  const memory = createMemoryDb([[core_content_trash, rows]]);
  const values: Record<string, unknown> = {
    core: { contentModels: [] },
    db: memory.db,
    log: { debug: () => undefined, error: () => undefined },
  };
  const c = { get: (key: string) => values[key] } as unknown as Context;

  return {
    result: await purgeExpiredContentTrash(c, { now: NOW }),
    rows: memory.rows(core_content_trash),
  };
};

describe("the Recycle Bin retention worker", () => {
  it("leaves entries of an uninstalled content type untouched and diagnosable", async () => {
    const { result, rows } = await run([entry(1, {})]);

    expect(result).toEqual({
      failed: 0,
      purged: 0,
      skipped: 0,
      uninstalled: 1,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.purgeError).toBe(CONTENT_TRASH_CODES.typeNotInstalled);
  });

  it.each([
    ["not expired yet", { expiresAt: new Date(NOW.getTime() + DAY) }],
    ["failed too often", { purgeAttempts: 5 }],
    [
      "failed less than an hour ago",
      { purgeFailedAt: new Date(NOW.getTime() - 10 * 60 * 1000) },
    ],
  ])("does not pick up an entry that is %s", async (_label, overrides) => {
    const { result } = await run([entry(1, overrides)]);

    expect(result.uninstalled + result.purged + result.failed).toBe(0);
  });
});
