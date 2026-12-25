import { core_content_containers } from "@vitnode/api/database/content-containers";
import { core_content_submissions } from "@vitnode/api/database/content-submissions";
import { core_content_tags } from "@vitnode/api/database/tags";
import { describe, expect, it } from "vitest";

import { TOPIC_TAGS_MAX } from "@/content/tags";
import { forum_topics } from "@/database/topics";
import { manifest } from "@/manifest.gen";
import {
  createForumSite,
  FORUM,
  type ForumSite,
  paragraph,
  USER,
} from "@/tests/forum-site";

const TOPICS = `/${manifest.id}/content/topics`;
const range = (to: number) => Array.from({ length: to }, (_, i) => i + 1);
const tooMany = (max: number) => ({
  code: "too_many_tags",
  field: "tags",
  message: String(max),
});

const limitOf = async (site: ForumSite, contentTypeId = "forum.topic") => {
  const { body, status } = await site.request(
    "GET",
    `/@vitnode/core/tags/limit?contentTypeId=${contentTypeId}`,
  );

  return status === 200 ? body.max : status;
};

const write = async (site: ForumSite, tags: number[]) =>
  await site.request("POST", TOPICS, {
    as: USER.STARTER,
    body: {
      values: {
        body: paragraph("Which one?"),
        forum: FORUM.HELP,
        tags,
        title: "A new topic",
      },
    },
  });

const edit = async (
  site: ForumSite,
  id: number,
  values: { tags?: number[]; title?: string },
) => {
  const topic = site.rows(forum_topics).find(row => row.id === id);

  return await site.request("PATCH", `${TOPICS}/${id}`, {
    as: USER.STARTER,
    body: { expectedVersion: topic?.version, values },
  });
};

const tagsOf = (site: ForumSite, id: number) =>
  site
    .rows(core_content_tags)
    .filter(({ itemId }) => itemId === String(id))
    .sort((a, b) => Number(a.position) - Number(b.position))
    .map(({ tagId }) => tagId);

describe("the tag limit of topics", () => {
  it("is each app's own, for forms and for every write", async () => {
    const usual = createForumSite();
    const raised = createForumSite({ topicTagsMax: 12 });

    expect([await limitOf(usual), await limitOf(raised)]).toEqual([
      TOPIC_TAGS_MAX,
      12,
    ]);
    for (const other of ["forum.comment", "forum.none"]) {
      expect(await limitOf(raised, other)).toBe(404);
    }
    for (const [site, max] of [
      [usual, TOPIC_TAGS_MAX],
      [raised, 12],
    ] as const) {
      expect((await write(site, range(max))).status).toBe(201);
      const refused = await write(site, range(max + 1));
      expect(refused.status).toBe(400);
      expect(refused.body.issues).toEqual([tooMany(max)]);
      expect(site.rows(forum_topics)).toHaveLength(1);
    }
  });

  it("stops an import before it writes, so its transaction goes on", async () => {
    const site = createForumSite();

    await expect(
      site.importTopic({ tags: range(TOPIC_TAGS_MAX + 1) }),
    ).rejects.toMatchObject({ name: "ZodError" });
    expect(site.rows(forum_topics)).toEqual([]);

    const raised = createForumSite({ topicTagsMax: 10 });
    const { id } = await raised.importTopic({ tags: range(10).toReversed() });
    expect(tagsOf(raised, id)).toEqual(range(10).toReversed());
  });

  it("takes nothing from a topic when it is lowered", async () => {
    const raised = createForumSite({ topicTagsMax: 10 });
    const { id } = await raised.importTopic({ tags: range(10) });
    const site = createForumSite({ memory: raised.memory });

    expect((await edit(site, id, { title: "Another title" })).status).toBe(200);
    expect(tagsOf(site, id)).toEqual(range(10));
    // The form sends every tag again.
    const same = { tags: range(10), title: "One more title" };
    expect((await edit(site, id, same)).status).toBe(200);
    const swapped = await edit(site, id, { tags: [...range(9), 11] });
    expect([swapped.status, swapped.body.issues]).toEqual([
      400,
      [tooMany(TOPIC_TAGS_MAX)],
    ]);
    expect(tagsOf(site, id)).toEqual(range(10));

    expect((await edit(site, id, { tags: range(4) })).status).toBe(200);
    expect((await edit(site, id, { tags: [...range(4), 11] })).status).toBe(
      200,
    );
    expect(tagsOf(site, id)).toEqual([...range(4), 11]);
  });

  it("is checked for an edit that waits for approval", async () => {
    const raised = createForumSite({ topicTagsMax: 8 });
    const { id } = await raised.importTopic({ tags: [1] });
    await raised.script(async c => {
      await c
        .get("db")
        .update(core_content_containers)
        .set({
          policies: {
            "forum.topic": { authorEdit: "always", edits: "approve" },
          },
        });
    });
    expect((await edit(raised, id, { tags: range(8) })).status).toBe(200);
    expect(raised.rows(core_content_submissions)).toMatchObject([
      { kind: "edit", status: "pending" },
    ]);

    const site = createForumSite({ memory: raised.memory });
    const refused = await edit(site, id, { tags: range(9) });

    expect([refused.status, refused.body.issues]).toEqual([
      400,
      [tooMany(TOPIC_TAGS_MAX)],
    ]);
    expect(tagsOf(site, id)).toEqual([1]);
  });
});
