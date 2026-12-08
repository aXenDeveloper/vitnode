import { describe, expect, it } from "vitest";

import type {
  RichTextDocument,
  RichTextNode,
} from "@/content/rich-text/document";

import type { LegalTranslation, LegalVersionTiming } from "./legal";

import {
  diffLegalDocuments,
  isTermsAcceptanceRequiredError,
  legalDiffStats,
  legalDraftIssues,
  legalRichTextUnsupportedType,
  legalVersionStatus,
  pickLegalTranslation,
  resolveLegalDocumentState,
  resolveTermsStanding,
} from "./legal";

const NOW = new Date("2027-06-01T12:00:00.000Z");
const PAST = "2027-01-01T00:00:00.000Z";
const FUTURE = "2027-07-01T00:00:00.000Z";

const version = (
  number: number,
  action: LegalVersionTiming["action"],
  effectiveAt = PAST,
): LegalVersionTiming => ({ action, effectiveAt, version: number });

const paragraph = (text: string, attrs?: Record<string, unknown>) =>
  ({
    type: "paragraph",
    ...(attrs ? { attrs } : {}),
    content: [{ type: "text", text }],
  }) as RichTextNode;

const heading = (text: string) =>
  ({
    type: "heading",
    attrs: { level: 2 },
    content: [{ type: "text", text }],
  }) as RichTextNode;

const doc = (...content: RichTextNode[]): RichTextDocument => ({
  type: "doc",
  content,
});

const translation = (
  languageCode: string,
  overrides: Partial<LegalTranslation> = {},
): LegalTranslation => ({
  acceptanceLabel: "I accept",
  body: doc(paragraph("Body")),
  languageCode,
  summary: "What changed",
  title: "Terms",
  ...overrides,
});

describe("resolveLegalDocumentState", () => {
  it("picks the newest effective, newest upcoming and newest effective require version", () => {
    const state = resolveLegalDocumentState(
      [
        version(3, "inform"),
        version(1, "require"),
        version(2, "require"),
        version(4, "require", FUTURE),
      ],
      NOW,
    );

    expect(state.effective?.version).toBe(3);
    expect(state.minimumAccepted?.version).toBe(2);
    expect(state.upcoming?.version).toBe(4);
  });

  it("treats a version effective exactly now as effective", () => {
    const state = resolveLegalDocumentState(
      [version(1, "require", NOW.toISOString())],
      NOW,
    );

    expect(state.effective?.version).toBe(1);
    expect(state.upcoming).toBeNull();
  });
});

describe("resolveTermsStanding", () => {
  const standing = (
    versions: LegalVersionTiming[],
    accepted: number[],
  ): ReturnType<typeof resolveTermsStanding> =>
    resolveTermsStanding(resolveLegalDocumentState(versions, NOW), accepted);

  it("is inactive while no Terms version is effective, even with one upcoming", () => {
    expect(standing([version(1, "require", FUTURE)], [])).toEqual({
      status: "inactive",
    });
  });

  it("requires a member who never accepted any version", () => {
    expect(standing([version(1, "require")], [])).toEqual({
      effectiveVersion: 1,
      lastAcceptedVersion: null,
      minimumVersion: 1,
      status: "required",
    });
  });

  it("does not block on informational versions released after the accepted require version", () => {
    expect(
      standing(
        [version(1, "require"), version(2, "inform"), version(3, "inform")],
        [1],
      ),
    ).toEqual({
      effectiveVersion: 3,
      lastAcceptedVersion: 1,
      status: "cleared",
    });
  });

  it("requires a member again once a newer require version is effective", () => {
    expect(
      standing(
        [version(1, "require"), version(2, "inform"), version(3, "require")],
        [1, 2],
      ),
    ).toEqual({
      effectiveVersion: 3,
      lastAcceptedVersion: 2,
      minimumVersion: 3,
      status: "required",
    });
  });

  it("clears a member who accepted a version later than the minimum", () => {
    expect(
      standing([version(1, "require"), version(2, "inform")], [2]),
    ).toMatchObject({ lastAcceptedVersion: 2, status: "cleared" });
  });

  it("ignores an accepted version newer than the effective one", () => {
    // An upcoming version cannot be accepted ahead of time; a stray record
    // for it must not clear a member against the effective text.
    expect(
      standing([version(1, "require"), version(2, "require", FUTURE)], [2]),
    ).toMatchObject({ lastAcceptedVersion: null, status: "required" });
  });
});

describe("legalVersionStatus", () => {
  it.each([
    [version(3, "inform", FUTURE), 2, "upcoming"],
    [version(2, "inform"), 2, "effective"],
    [version(1, "require"), 2, "archived"],
  ] as const)(
    "derives %o with effective v%i as %s",
    (row, effective, status) => {
      expect(legalVersionStatus(row, effective, NOW)).toBe(status);
    },
  );
});

describe("pickLegalTranslation", () => {
  const translations = [
    translation("de"),
    translation("en"),
    translation("pl"),
  ];

  it("returns the requested language when the version has it", () => {
    expect(pickLegalTranslation(translations, "pl", "en")).toEqual({
      isFallback: false,
      translation: translations[2],
    });
  });

  it("falls back to the frozen default language and flags it", () => {
    expect(pickLegalTranslation(translations, "fr", "en")).toEqual({
      isFallback: true,
      translation: translations[1],
    });
  });

  it("falls back to the first translation when the default is missing too", () => {
    expect(pickLegalTranslation(translations, "fr", "es")).toEqual({
      isFallback: true,
      translation: translations[0],
    });
  });

  it.each([null, undefined])(
    "does not call the default a fallback when no language was asked for (%s)",
    languageCode => {
      expect(
        pickLegalTranslation(translations, languageCode, "en")?.isFallback,
      ).toBe(false);
    },
  );

  it("returns null for a version without translations", () => {
    expect(pickLegalTranslation([], "en", "en")).toBeNull();
  });
});

describe("legalDraftIssues", () => {
  it("accepts a complete draft", () => {
    expect(
      legalDraftIssues([translation("en"), translation("pl")], {
        defaultLanguageCode: "en",
        kind: "terms",
      }),
    ).toEqual([]);
  });

  it("reports a missing default language", () => {
    expect(
      legalDraftIssues([translation("pl")], {
        defaultLanguageCode: "en",
        kind: "privacy",
      }),
    ).toEqual([{ field: "defaultLanguage", languageCode: "en" }]);
  });

  it("reports every blank field of every published language", () => {
    expect(
      legalDraftIssues(
        [
          translation("en"),
          translation("pl", {
            acceptanceLabel: " ",
            body: doc(paragraph("  ")),
            summary: "",
            title: "\n",
          }),
        ],
        { defaultLanguageCode: "en", kind: "terms" },
      ),
    ).toEqual([
      { field: "title", languageCode: "pl" },
      { field: "body", languageCode: "pl" },
      { field: "summary", languageCode: "pl" },
      { field: "acceptanceLabel", languageCode: "pl" },
    ]);
  });

  it("does not ask the Privacy Policy for an acceptance statement", () => {
    expect(
      legalDraftIssues([translation("en", { acceptanceLabel: "" })], {
        defaultLanguageCode: "en",
        kind: "privacy",
      }),
    ).toEqual([]);
  });
});

describe("legalRichTextUnsupportedType", () => {
  it.each([
    ["text and structure", doc(heading("A"), paragraph("B")), null],
    ["an image", doc({ type: "image", attrs: { src: "/a.png" } }), "image"],
    [
      "a mention mark",
      doc({
        type: "paragraph",
        content: [{ type: "text", text: "x", marks: [{ type: "mention" }] }],
      }),
      "mention",
    ],
  ])("answers %s with %s", (_label, body, expected) => {
    expect(legalRichTextUnsupportedType(body)).toBe(expected);
  });
});

describe("isTermsAcceptanceRequiredError", () => {
  it.each([
    [{ code: "TERMS_ACCEPTANCE_REQUIRED", effectiveVersion: 2 }, true],
    [{ code: "TERMS_ACCEPTANCE_REQUIRED" }, false],
    [{ code: "TERMS_VERSION_SUPERSEDED", effectiveVersion: 2 }, false],
    ["Forbidden", false],
  ])("reads %o as %s", (body, expected) => {
    expect(isTermsAcceptanceRequiredError(body)).toBe(expected);
  });
});

describe("diffLegalDocuments", () => {
  it("keeps identical blocks unchanged", () => {
    expect(
      diffLegalDocuments(doc(paragraph("Same")), doc(paragraph("Same"))),
    ).toEqual([{ kind: "unchanged", node: paragraph("Same") }]);
  });

  it.each([
    ["an editor default attribute", paragraph("Same", { textAlign: null })],
    [
      "reordered keys",
      {
        content: [{ text: "Same", type: "text" }],
        type: "paragraph",
      },
    ],
    ["an empty attrs object", paragraph("Same", {})],
  ])("treats blocks that differ only by %s as unchanged", (_label, after) => {
    // Regression: Tiptap writes `attrs: { textAlign: null }` and jsonb
    // reorders keys; neither is a change a reader can see.
    expect(diffLegalDocuments(doc(paragraph("Same")), doc(after))).toEqual([
      { kind: "unchanged", node: paragraph("Same") },
    ]);
  });

  it("still sees a real attribute change", () => {
    expect(
      diffLegalDocuments(
        doc(paragraph("Same words here")),
        doc(paragraph("Same words here", { textAlign: "center" })),
      ).map(block => block.kind),
    ).toEqual(["changed"]);
  });

  it("pairs an edited block as changed and keeps the rest in order", () => {
    const blocks = diffLegalDocuments(
      doc(
        heading("Intro"),
        paragraph("We collect your email address to send you notices."),
        paragraph("Old closing words"),
      ),
      doc(
        heading("Intro"),
        paragraph("We collect your email address to send you legal notices."),
        paragraph("Old closing words"),
        paragraph("A brand new section"),
      ),
    );

    expect(blocks.map(block => block.kind)).toEqual([
      "unchanged",
      "changed",
      "unchanged",
      "added",
    ]);
    expect(blocks[1]).toMatchObject({
      after: paragraph(
        "We collect your email address to send you legal notices.",
      ),
      before: paragraph("We collect your email address to send you notices."),
    });
  });

  it("reports a dissimilar replacement as a removal and an addition", () => {
    expect(
      diffLegalDocuments(
        doc(paragraph("Cookies are used for analytics")),
        doc(paragraph("Disputes go to arbitration")),
      ).map(block => block.kind),
    ).toEqual(["removed", "added"]);
  });

  it("does not pair blocks of different types", () => {
    expect(
      diffLegalDocuments(
        doc(paragraph("Section one")),
        doc(heading("Section one")),
      ).map(block => block.kind),
    ).toEqual(["removed", "added"]);
  });

  it.each([
    ["no earlier version", null, doc(paragraph("A")), ["added"]],
    ["an emptied document", doc(paragraph("A")), undefined, ["removed"]],
  ])("handles %s", (_label, before, after, kinds) => {
    expect(diffLegalDocuments(before, after).map(block => block.kind)).toEqual(
      kinds,
    );
  });
});

describe("legalDiffStats", () => {
  it("counts added, changed and removed blocks, not unchanged ones", () => {
    expect(
      legalDiffStats([
        { kind: "unchanged", node: paragraph("a") },
        { after: paragraph("b"), kind: "added" },
        { after: paragraph("c"), kind: "added" },
        { after: paragraph("d"), before: paragraph("e"), kind: "changed" },
        { before: paragraph("f"), kind: "removed" },
      ]),
    ).toEqual({ added: 2, changed: 1, removed: 1 });
  });
});
