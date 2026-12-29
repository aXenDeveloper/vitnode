import { BookOpenIcon } from "@phosphor-icons/react/ssr";
import { describe, expect, it } from "vitest";

import {
  copyableHeaderLinks,
  documentOfDraft,
  draftIssues,
  draftOfConfig,
  draftOfDocument,
  INHERIT_DRAFT,
  moveItem,
  newDraftHeaderItem,
  pathWithoutLocalePrefix,
  shortcutOf,
} from "./navigation-model";

const CustomIcon = () => null;

const MESSAGES: Record<string, Record<string, string>> = {
  en: { "nav.blog": "Blog", "nav.docs": "Docs", "nav.guides": "Guides" },
  pl: { "nav.docs": "Dokumentacja" },
};
const lookups = Object.fromEntries(
  Object.entries(MESSAGES).map(([code, messages]) => [
    code,
    (key: string) => messages[key],
  ]),
);

describe("draftOfConfig", () => {
  it("copies the configured menus with every language's text and catalog icons", () => {
    const { draft, notes } = draftOfConfig(
      {
        header: [
          {
            href: "/docs",
            icon: BookOpenIcon,
            items: [
              {
                description: "nav.guides",
                href: "/docs/guides",
                title: "nav.guides",
              },
            ],
            title: "nav.docs",
          },
        ],
        mobileBottomBar: [
          { href: "/blog", icon: CustomIcon, title: "nav.blog" },
        ],
      },
      lookups,
      "en",
    );

    expect(draft).toMatchObject({
      header: [
        {
          href: "/docs",
          icon: "book-open",
          isDropdown: true,
          items: [
            {
              description: [{ languageCode: "en", value: "Guides" }],
              label: [{ languageCode: "en", value: "Guides" }],
            },
          ],
          label: [
            { languageCode: "en", value: "Docs" },
            { languageCode: "pl", value: "Dokumentacja" },
          ],
        },
      ],
      mobileBottomBar: [{ href: "/blog", icon: null }],
      mode: "override",
    });
    expect(notes).toEqual([{ label: "Blog", reason: "custom_icon" }]);
    expect(draftIssues(draft, "en")).toEqual([]);
  });

  it("starts an empty copy from an app without configured menus", () => {
    expect(draftOfConfig(undefined, lookups, "en").draft).toEqual({
      header: [],
      mobileBottomBar: [],
      mode: "override",
    });
  });
});

describe("drafts and documents", () => {
  it("keeps inheriting and an empty menu apart", () => {
    expect(documentOfDraft(INHERIT_DRAFT)).toBeNull();
    expect(draftOfDocument(null)).toEqual(INHERIT_DRAFT);
    expect(
      documentOfDraft({ header: [], mobileBottomBar: [], mode: "override" }),
    ).toEqual({ header: [], mobileBottomBar: [] });
  });

  it("publishes a dropdown without links as a plain link, and reads it back", () => {
    const item = {
      ...newDraftHeaderItem(true),
      href: "/forum",
      label: [{ languageCode: "en", value: "Forum" }],
    };
    const document = documentOfDraft({
      header: [item],
      mobileBottomBar: [],
      mode: "override",
    });

    expect(document?.header[0]).not.toHaveProperty("items");
    expect(draftOfDocument(document).header[0]).toMatchObject({
      href: "/forum",
      id: item.id,
      isDropdown: false,
    });
  });

  it("reports no problems while inheriting", () => {
    expect(draftIssues(INHERIT_DRAFT, "en")).toEqual([]);
  });
});

describe("edits", () => {
  it.each([
    [0, 2, ["b", "c", "a"]],
    [2, 0, ["c", "a", "b"]],
    [1, 9, ["a", "c", "b"]],
    [1, 1, ["a", "b", "c"]],
  ])("moves %i to %i", (from, to, expected) => {
    expect(moveItem(["a", "b", "c"], from, to)).toEqual(expected);
  });

  it("copies a header link into an independent shortcut", () => {
    const source = {
      href: "/docs",
      icon: "book-open",
      id: "docs",
      isOpenInNewTab: false,
      item: null,
      label: [{ languageCode: "en", value: "Docs" }],
    };
    const shortcut = shortcutOf(source);
    // Editing the header row in place must not reach the shortcut.
    for (const text of source.label) text.value = "Changed";
    source.href = "/changed";

    expect(shortcut.id).not.toBe("docs");
    expect(shortcut).toMatchObject({
      href: "/docs",
      label: [{ languageCode: "en", value: "Docs" }],
    });
  });

  it("offers links and dropdown links with a destination to copy", () => {
    const header = [
      {
        ...newDraftHeaderItem(true),
        href: "/a",
        items: [
          { ...newDraftHeaderItem(false), description: [], href: "/b" },
          { ...newDraftHeaderItem(false), description: [], href: " " },
        ],
      },
    ];

    expect(copyableHeaderLinks(header).map(link => link.href)).toEqual([
      "/a",
      "/b",
    ]);
  });

  it.each([
    ["/pl/forum", "/forum"],
    ["/pl", "/"],
    ["/pl?x=1", "/?x=1"],
    ["/plugins", null],
    ["/forum/pl", null],
    ["https://example.com/pl", null],
  ])("stores %s as %s", (href, expected) => {
    expect(pathWithoutLocalePrefix(href, ["en", "pl"])).toBe(expected);
  });
});
