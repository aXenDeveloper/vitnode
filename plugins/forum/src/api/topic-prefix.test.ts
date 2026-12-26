import { core_content_containers } from "@vitnode/api/database/content-containers";
import { core_content_tags } from "@vitnode/api/database/tags";
import { describe, expect, it } from "vitest";

import { topicPrefixes } from "@/content/prefix";
import { forum_topics } from "@/database/topics";
import { manifest } from "@/manifest.gen";
import { createForumSite, FORUM, paragraph, USER } from "@/tests/forum-site";

const TOPICS = `/${manifest.id}/content/topics`;

describe("topic prefixes", () => {
  it("uses the first occurrence of each trimmed label and skips empty or oversized lines", () => {
    expect(
      topicPrefixes("  Help  \r\n\nNews\nHelp\n" + "x".repeat(33)),
    ).toEqual(["Help", "News"]);
    expect(topicPrefixes(undefined)).toEqual([]);
  });

  it("checks the forum on create and edit and leaves a retired prefix alone", async () => {
    const site = createForumSite();
    const configure = async (prefixes: string) => {
      await site.script(async c => {
        await c
          .get("db")
          .update(core_content_containers)
          .set({ metadata: { prefixes } });
      });
    };
    await configure("Help\nNews");
    const create = async (prefix: string) =>
      await site.request("POST", TOPICS, {
        as: USER.STARTER,
        body: {
          values: {
            body: paragraph("Ideas?"),
            forum: FORUM.HELP,
            prefix,
            tags: [1],
            title: "Where to start",
          },
        },
      });
    expect((await create("Staff only")).status).toBe(400);
    const created = await create("Help");
    expect(created.status).toBe(201);
    const id = Number(created.body.id);
    const topic = () => site.rows(forum_topics).find(row => row.id === id);
    expect(topic()).toMatchObject({ prefix: "Help", title: "Where to start" });
    expect(
      site.rows(core_content_tags).filter(row => row.itemId === String(id)),
    ).toHaveLength(1);
    const update = async (prefix: string | null) =>
      await site.request("PATCH", `${TOPICS}/${id}`, {
        as: USER.STARTER,
        body: {
          expectedVersion: topic()?.version,
          values: { prefix, title: "New title" },
        },
      });
    await configure("News");
    expect((await update("Invented")).status).toBe(400);
    expect((await update("Help")).status).toBe(200);
    expect((await update("News")).status).toBe(200);
    expect((await update(null)).status).toBe(200);
    expect(topic()).toMatchObject({ prefix: null, title: "New title" });
    expect((await update("Help")).status).toBe(400);
  });
});
