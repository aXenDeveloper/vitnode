import { core_content_activity } from "@vitnode/api/database/content-activity";
import { core_content_containers } from "@vitnode/api/database/content-containers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { forumPrefixIds } from "@/content/prefix";
import { forum_prefixes } from "@/database/prefixes";
import { forum_topics } from "@/database/topics";
import { manifest } from "@/manifest.gen";
import { createForumSite, FORUM, paragraph, USER } from "@/tests/forum-site";

const TOPICS = `/${manifest.id}/content/topics`;
const HELP = 1;
const NEWS = 2;
/** Kept for a role nobody here has. */
const STAFF = 3;

/** Forum `HELP` offers all three prefixes, `LOUNGE` only News. */
const prefixSite = async (settings: { prefixRequired?: boolean } = {}) => {
  const site = createForumSite();
  const setForum = async (id: number, metadata: Record<string, unknown>) => {
    await site.script(async c => {
      await c
        .get("db")
        .update(core_content_containers)
        .set({ metadata })
        .where(eq(core_content_containers.id, id));
    });
  };
  await site.script(async c => {
    await c
      .get("db")
      .insert(forum_prefixes)
      .values(
        [HELP, NEWS, STAFF].map(id => ({
          id,
          mergedIntoId: null,
          name: [{ languageCode: "en", value: `Prefix ${id}` }],
          roleIds: id === STAFF ? [99] : null,
          slug: `prefix-${id}`,
          status: "active" as const,
        })),
      );
  });
  await setForum(FORUM.HELP, { prefixes: "1,2,3", ...settings });
  await setForum(FORUM.LOUNGE, { polls: false, prefixes: "2" });
  const create = async (prefix: null | number, as: number = USER.STARTER) =>
    await site.request("POST", TOPICS, {
      as,
      body: {
        values: {
          body: paragraph("Ideas?"),
          forum: FORUM.HELP,
          prefix,
          title: "Where to start",
        },
      },
    });
  const topic = (id: number) =>
    site.rows(forum_topics).find(row => row.id === id);

  return { create, setForum, site, topic };
};

describe("topic prefixes", () => {
  it("reads a forum's list in order and ignores anything but ids", () => {
    expect(forumPrefixIds("7,3,7, 12")).toEqual([7, 3, 12]);
    expect(forumPrefixIds("Question\nGuide")).toEqual([]);
    expect(forumPrefixIds(undefined)).toEqual([]);
  });

  it("takes only a prefix the forum offers and the member's roles may use", async () => {
    const { create, topic } = await prefixSite();
    expect((await create(42)).status).toBe(400);
    expect((await create(STAFF)).status).toBe(400);
    // A moderator of the forum may use every prefix it offers.
    expect((await create(STAFF, USER.MODERATOR)).status).toBe(201);
    const created = await create(HELP);
    expect(created.status).toBe(201);
    expect(topic(Number(created.body.id))).toMatchObject({ prefix: HELP });
  });

  it("keeps a retired prefix through edits, and records a change", async () => {
    const { create, setForum, site, topic } = await prefixSite();
    const id = Number((await create(HELP)).body.id);
    const update = async (prefix: null | number) =>
      await site.request("PATCH", `${TOPICS}/${id}`, {
        as: USER.STARTER,
        body: {
          expectedVersion: topic(id)?.version,
          values: { prefix, title: "New title" },
        },
      });
    await setForum(FORUM.HELP, { prefixes: "2" });
    expect((await update(HELP)).status).toBe(200);
    expect((await update(NEWS)).status).toBe(200);
    expect((await update(HELP)).status).toBe(400);
    const changes = site
      .rows(core_content_activity)
      .filter(row => row.action === "prefix_changed");
    expect(changes).toHaveLength(1);
    expect(changes[0]?.data).toMatchObject({
      from: { id: HELP },
      to: { id: NEWS },
    });
  });

  it("asks for a prefix where the forum requires one", async () => {
    const { create, site, topic } = await prefixSite({ prefixRequired: true });
    const refused = await create(null);
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({
      issues: [{ field: "prefix", message: "prefix_required" }],
    });
    const id = Number((await create(HELP)).body.id);
    const clear = await site.request("PATCH", `${TOPICS}/${id}`, {
      as: USER.STARTER,
      body: { expectedVersion: topic(id)?.version, values: { prefix: null } },
    });
    expect(clear.status).toBe(400);
  });

  it("drops a prefix the new forum does not offer, or takes the one sent along", async () => {
    const { create, setForum, site, topic } = await prefixSite();
    const move = async (id: number, values?: object) =>
      await site.request("POST", `${TOPICS}/${id}/move`, {
        as: USER.MODERATOR,
        body: { to: FORUM.LOUNGE, ...(values ? { values } : {}) },
      });
    const dropped = Number((await create(HELP)).body.id);
    expect((await move(dropped)).status).toBe(200);
    expect(topic(dropped)).toMatchObject({
      forum: FORUM.LOUNGE,
      prefix: null,
    });

    const replaced = Number((await create(HELP)).body.id);
    expect((await move(replaced, { title: "Sneaky" })).status).toBe(400);
    expect((await move(replaced, { prefix: NEWS })).status).toBe(200);
    expect(topic(replaced)).toMatchObject({ prefix: NEWS });

    await setForum(FORUM.LOUNGE, { prefixes: "2", prefixRequired: true });
    const needed = Number((await create(HELP)).body.id);
    expect((await move(needed)).status).toBe(400);
    expect(topic(needed)).toMatchObject({ forum: FORUM.HELP, prefix: HELP });
  });
});
