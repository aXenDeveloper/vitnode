import type { AnalyticsCapabilities } from "@vitnode/api/lib/analytics/contract";

import { describe, expect, it } from "vitest";

import {
  analyticsRepliesNoun,
  analyticsSectionOptions,
  analyticsSourceColors,
  analyticsSourceLabels,
} from "./report-context";

const source = (
  pluginId: string,
  contentTypeId: string,
  kind: "reply" | "root",
) => ({
  contentTypeId: `acme.${contentTypeId}`,
  key: `${pluginId}:${contentTypeId}`,
  kind,
  pluginId,
  sections: [],
});

const sources = [
  source("@acme/blog", "articles", "root"),
  source("@acme/blog", "comments", "reply"),
  source("@acme/forum", "topics", "root"),
  source("@acme/forum", "comments", "reply"),
] as unknown as AnalyticsCapabilities["sources"];

const messages: Record<string, string> = {
  "@acme/blog.title": "Blog",
  "@acme/forum.title": "Forum",
};
const t = Object.assign((key: string) => messages[key] ?? key, {
  has: (key: string) => key in messages,
});

describe("analyticsSourceLabels", () => {
  it("adds the plugin to replies when several plugins have some", () => {
    const labels = analyticsSourceLabels(sources, t);

    expect(labels.get("@acme/blog:comments")?.title).toMatch(/\(Blog\)$/);
    expect(labels.get("@acme/forum:comments")?.title).toMatch(/\(Forum\)$/);
    expect(labels.get("@acme/forum:topics")?.title).not.toContain("(");
  });

  it("leaves the only plugin's replies alone", () => {
    const labels = analyticsSourceLabels(sources.slice(0, 2), t);

    expect(labels.get("@acme/blog:comments")?.title).not.toContain("(");
  });
});

describe("analyticsSourceColors", () => {
  it("gives replies the color of what they reply to", () => {
    const colors = analyticsSourceColors(sources);
    const topics = colors.get("@acme/forum:topics");

    expect(topics).toBeDefined();
    expect(topics).not.toBe(colors.get("@acme/blog:articles"));
    expect(colors.get("@acme/forum:comments")).toBe(topics);
  });
});

describe("analyticsRepliesNoun", () => {
  const nounOf = (nouns: string[]) =>
    analyticsRepliesNoun(
      sources,
      new Map(
        sources.map(({ key }, index) => [
          key,
          { noun: nouns[index] ?? "", plugin: "", singular: "", title: "" },
        ]),
      ),
    );

  it("takes the plugins' own word when they agree", () => {
    expect(nounOf(["Articles", "Comments", "Topics", "Comments"])).toBe(
      "Comments",
    );
  });

  it("gives none when they don't", () => {
    expect(nounOf(["Articles", "Comments", "Topics", "Answers"])).toBeNull();
  });
});

describe("analyticsSectionOptions", () => {
  it("lists each section once and tells apart two plugins' equal names", () => {
    const withSections = sources.map(item => ({
      ...item,
      sections: item.pluginId.endsWith("blog")
        ? [{ key: "@acme/blog:1", label: "Community" }]
        : [
            { key: "@acme/forum:1", label: "Community" },
            { key: "@acme/forum:2", label: "Guides" },
          ],
    }));

    expect(
      analyticsSectionOptions(
        withSections,
        analyticsSourceLabels(withSections, t),
      ),
    ).toEqual([
      { label: "Community (Blog)", value: "@acme/blog:1" },
      { label: "Community (Forum)", value: "@acme/forum:1" },
      { label: "Guides", value: "@acme/forum:2" },
    ]);
  });
});
