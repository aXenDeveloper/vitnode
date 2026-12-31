import { core_moderators_permissions } from "@vitnode/api/database/moderators";
import { describe, expect, it } from "vitest";

import { forumRef } from "@/content/refs";
import { manifest } from "@/manifest.gen";
import { createForumSite, FORUM, USER } from "@/tests/forum-site";

const library = (id: number) =>
  `/${manifest.id}/forum/forums/${id}/reply-templates`;
const path = library(FORUM.HELP);
const moderator = { as: USER.MODERATOR };
const reply = {
  action: "create",
  title: " Evidence ",
  body: " Send a replay.\nInclude the time. ",
};
const create = { change: reply, expectedVersion: 0 };

describe("Forum moderator reply templates", () => {
  it.each([
    ["GET", undefined],
    ["POST", create],
  ] as const)(
    "%s checks identity and permission before serving a library",
    async (method, body) => {
      const site = createForumSite();
      expect((await site.request(method, path, { body })).status).toBe(401);
      expect(
        (await site.request(method, path, { as: USER.STARTER, body })).status,
      ).toBe(403);
      expect(
        (await site.request(method, library(999), { ...moderator, body }))
          .status,
      ).toBe(404);
    },
  );

  it("keeps a use-only grant within its forum", async () => {
    const site = createForumSite();
    await site.inTransaction(async (_c, tx) => {
      await tx.update(core_moderators_permissions).set({
        unrestricted: false,
        permissions: [
          {
            plugin: manifest.id,
            module: "templates",
            permission: "can_use",
            scope: {
              family: forumRef.id,
              mode: "selected",
              ids: [String(FORUM.HELP)],
            },
          },
        ],
      });
    });
    expect(await site.request("GET", path, moderator)).toMatchObject({
      status: 200,
      body: { items: [], canManage: false },
    });
    expect(
      (await site.request("POST", path, { ...moderator, body: create })).status,
    ).toBe(403);
    expect(
      (await site.request("GET", library(FORUM.LOUNGE), moderator)).status,
    ).toBe(403);
  });

  it("writes only this forum's replies, refusing stale edits and deleted ids", async () => {
    const site = createForumSite();
    const post = async (expectedVersion: number, change: object) =>
      await site.request("POST", path, {
        ...moderator,
        body: { expectedVersion, change },
      });
    expect((await post(0, { ...reply, body: "   " })).status).toBe(400);
    expect((await post(0, { ...reply, title: "x".repeat(81) })).status).toBe(
      400,
    );
    const created = await post(0, reply);
    expect(created).toMatchObject({
      status: 200,
      body: {
        canManage: true,
        version: 1,
        items: [{ title: "Evidence", body: reply.body.trim() }],
      },
    });
    expect((await site.request("GET", path, moderator)).body).toEqual(
      created.body,
    );
    expect(
      (await site.request("GET", library(FORUM.LOUNGE), moderator)).body.items,
    ).toEqual([]);
    const [{ id }] = created.body.items as { id: string }[];
    const update = { ...reply, action: "update", id, title: "Appeal" };
    expect((await post(0, update)).status).toBe(409);
    expect(await post(1, update)).toMatchObject({
      status: 200,
      body: { items: [{ id, title: "Appeal" }], version: 2 },
    });
    expect(await post(2, { action: "delete", id })).toMatchObject({
      status: 200,
      body: { items: [], version: 3 },
    });
    expect((await post(3, update)).status).toBe(409);
    expect((await post(0, reply)).status).toBe(409);
  });
});
