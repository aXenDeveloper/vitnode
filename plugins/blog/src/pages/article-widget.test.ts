import { describe, expect, it } from "vitest";

import { articleWidgetQuery } from "./blog-queries";

describe("article widget cache", () => {
  it("isolates viewers, locales and categories but shares matching lists", () => {
    const key = articleWidgetQuery("en", 7, 3).queryKey;
    expect(articleWidgetQuery("en", 7, 3).queryKey).toEqual(key);
    expect(articleWidgetQuery("en", null, 3).queryKey).not.toEqual(key);
    expect(articleWidgetQuery("en", 9, 3).queryKey).not.toEqual(key);
    expect(articleWidgetQuery("pl", 7, 3).queryKey).not.toEqual(key);
    expect(articleWidgetQuery("en", 7).queryKey).not.toEqual(key);
    expect(articleWidgetQuery("en", 7, 2).queryKey).not.toEqual(key);
  });
});
