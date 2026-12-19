import { BookOpenIcon } from "@phosphor-icons/react/ssr";
import { describe, expect, it } from "vitest";

import { siteNavigationModel } from "./resolve";

const config = {
  header: [{ href: "/docs", icon: BookOpenIcon, title: "app.nav.docs" }],
  mobileBottomBar: [{ href: "/docs", title: "app.nav.docs" }],
};
const translate = (key: string) =>
  key === "app.nav.docs" ? "Docs" : undefined;
const language = { defaultLocale: "en", locale: "pl" };

describe("siteNavigationModel", () => {
  it.each([
    ["nothing was read", undefined],
    ["the read failed or the page was prerendered", null],
    ["the menus are inherited", { mode: "inherit" as const, revision: 4 }],
  ])("shows the configured menus when %s", (_, navigation) => {
    const model = siteNavigationModel({
      config,
      language,
      navigation,
      translate,
    });

    expect(model.origin).toBe("config");
    expect(model.header).toMatchObject([
      { href: "/docs", icon: BookOpenIcon, label: "Docs" },
    ]);
    expect(model.bottomBar).toHaveLength(1);
  });

  it("shows published menus in the visitor's language, falling back to the default", () => {
    const model = siteNavigationModel({
      config,
      language,
      navigation: {
        header: [
          {
            href: "/forum",
            icon: "book-open",
            id: "forum",
            items: [
              {
                description: [{ languageCode: "en", value: "All topics" }],
                href: "https://example.com",
                id: "all",
                isOpenInNewTab: true,
                label: [{ languageCode: "en", value: "All" }],
              },
            ],
            label: [
              { languageCode: "en", value: "Forum" },
              { languageCode: "pl", value: "Forum PL" },
            ],
          },
        ],
        mobileBottomBar: [],
        mode: "override",
        revision: 2,
      },
      translate,
    });

    expect(model).toEqual({
      bottomBar: [],
      header: [
        {
          href: "/forum",
          icon: "book-open",
          id: "forum",
          items: [
            {
              description: "All topics",
              href: "https://example.com",
              id: "all",
              isOpenInNewTab: true,
              label: "All",
            },
          ],
          label: "Forum PL",
        },
      ],
      origin: "published",
    });
  });

  it("keeps an explicitly empty published menu empty", () => {
    expect(
      siteNavigationModel({
        config,
        language,
        navigation: {
          header: [],
          mobileBottomBar: [],
          mode: "override",
          revision: 1,
        },
        translate,
      }),
    ).toEqual({ bottomBar: [], header: [], origin: "published" });
  });
});
