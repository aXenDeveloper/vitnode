import { contentTagLimitQueryOptions } from "@vitnode/core/components/tags/tags-query";
import { emptyRichTextDocument } from "@vitnode/core/content";
import { createVitNodeQueryClient } from "@vitnode/core/lib/query-client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { topicRef } from "@/content/refs";
import { TOPIC_TAGS_MAX } from "@/content/tags";

import { createTopicFormSchema } from "./topic-form";
import { loadTopicTagsMax } from "./topic-tag-limit";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the tag limit of the topic form", () => {
  it("is the site's own", async () => {
    const queryClient = createVitNodeQueryClient();
    queryClient.setQueryData(
      contentTagLimitQueryOptions(topicRef.id).queryKey,
      12,
    );

    await expect(loadTopicTagsMax(queryClient)).resolves.toBe(12);
  });

  it.each([
    [
      "an older API answers 404",
      async () => await Promise.resolve(new Response(null, { status: 404 })),
    ],
    [
      "the API is out of reach",
      async () => await Promise.reject(new TypeError("fetch failed")),
    ],
  ])("is the default when %s, so the page still opens", async (_l, fetch) => {
    vi.stubGlobal("fetch", vi.fn(fetch));

    await expect(loadTopicTagsMax(createVitNodeQueryClient())).resolves.toBe(
      TOPIC_TAGS_MAX,
    );
  });

  const tag = (id: number) => ({ id, label: `Tag ${id}`, slug: `tag-${id}` });
  const saved = [1, 2, 3, 4];
  it.each([
    ["the saved ones, although they are too many", saved, true],
    ["fewer of them", [4, 1, 2], true],
    ["a new one in place of another", [1, 2, 3, 9], false],
    ["a new one within the limit", [1, 2, 9], true],
  ])("lets %s through, like the server", (_label, ids, allowed) => {
    const schema = createTopicFormSchema(
      key => key,
      { body: emptyRichTextDocument(), tags: [], title: "", topicAnswers: "" },
      { current: saved, max: 3 },
    );

    const { error } = schema.shape.tags.safeParse(ids.map(tag));

    expect(error?.issues.map(({ message }) => message) ?? []).toEqual(
      allowed ? [] : ["tags.max"],
    );
  });
});
