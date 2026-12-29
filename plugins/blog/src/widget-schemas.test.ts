import { parseWidgetData, safeParseWidgetData } from "@vitnode/api/blocks";
import { describe, expect, it } from "vitest";

import {
  articleCarousel,
  featuredArticles,
  latestArticles,
} from "./widget-schemas";

describe("article widgets", () => {
  it("uses a short list unless the editor sets another limit", () => {
    expect(parseWidgetData(latestArticles, {}).limit).toBe(5);
    expect(parseWidgetData(articleCarousel, { limit: 12 }).limit).toBe(12);
  });

  it.each([0, 1.5, 13])("rejects a limit of %s", limit => {
    expect(safeParseWidgetData(latestArticles, { limit }).success).toBe(false);
  });

  it("requires a real category selection for editorial picks", () => {
    expect(safeParseWidgetData(featuredArticles, {}).success).toBe(false);
    expect(
      safeParseWidgetData(featuredArticles, { categoryId: 0 }).success,
    ).toBe(false);
    expect(
      parseWidgetData(featuredArticles, { categoryId: 21 }).categoryId,
    ).toBe(21);
  });
});
