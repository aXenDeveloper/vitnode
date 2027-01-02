import { FileTextIcon } from "@phosphor-icons/react/ssr";
import { afterEach, describe, expect, it } from "vitest";

import { setAppFeatures } from "@/lib/app-features";
import { navigationIconOf } from "@/lib/navigation-icons";

import { getSearchTypeRenderer, searchTypeKeys } from "./registry";

describe("rows of the app's own features", () => {
  afterEach(() => {
    setAppFeatures([]);
  });

  it("have the feature's icon, a name and a place in the filters", () => {
    setAppFeatures([
      {
        icon: "store",
        name: "bikes",
        nav: true,
        page: null,
        pages: [],
        reads: [],
        rowPages: ["bikes"],
        searchTitles: { bikes: "Used bikes" },
        views: async () => Promise.resolve({ featureViews: {} }),
      },
    ]);

    expect(getSearchTypeRenderer("app.bikes.bikes")).toMatchObject({
      icon: navigationIconOf("store"),
      label: "Used bikes",
    });
    expect(searchTypeKeys()).toContain("app.bikes.bikes");
  });

  it("are plain content once the feature is gone", () => {
    expect(getSearchTypeRenderer("app.bikes.bikes")).toMatchObject({
      icon: FileTextIcon,
      labelKey: "types.unknown",
    });
  });
});
