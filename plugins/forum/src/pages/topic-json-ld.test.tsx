import type { ComponentProps } from "react";

import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { TopicJsonLd } from "./topic-json-ld";

type Data = ComponentProps<typeof TopicJsonLd>["data"];

const authorIn = (topic: object): unknown => {
  const html = renderToStaticMarkup(
    <TopicJsonLd
      data={
        {
          canonicalUrl: "https://example.com/forum/topics/1-topic",
          commentCount: 0,
          description: "",
          locale: "en",
          topic: { title: "Topic", ...topic },
        } as Data
      }
    />,
  );
  const [, json = "{}"] = /<script[^>]*>(.*)<\/script>/.exec(html) ?? [];

  return (JSON.parse(json) as { author?: unknown }).author;
};

it("links a member's profile", () => {
  expect(
    authorIn({
      author: { name: "Ada", nameCode: "ada" },
      authorAttribution: null,
    }),
  ).toEqual({
    "@type": "Person",
    name: "Ada",
    url: "https://example.com/users/ada",
  });
});

it("names a guest without inventing a profile", () => {
  expect(
    authorIn({
      author: null,
      authorAttribution: { name: "Kasia", type: "guest" },
    }),
  ).toEqual({ "@type": "Person", name: "Kasia" });
});

it.each(["anonymous", "deleted", "unknown"])(
  "leaves an author who is %s out",
  type => {
    expect(
      authorIn({ author: null, authorAttribution: { type } }),
    ).toBeUndefined();
  },
);
