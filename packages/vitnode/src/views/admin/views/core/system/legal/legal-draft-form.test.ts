import { describe, expect, it } from "vitest";

import { legalTranslationsOf } from "./legal-draft-form";

const body = (text: string) => ({
  type: "doc" as const,
  content: text
    ? [{ type: "paragraph", content: [{ type: "text", text }] }]
    : [],
});

const EMPTY = { type: "doc", content: [] };

describe("legalTranslationsOf", () => {
  it("keeps one translation per language that has any text, sorted and trimmed", () => {
    expect(
      legalTranslationsOf({
        acceptanceLabel: [{ languageCode: "en", value: " I accept " }],
        body: [
          { languageCode: "en", value: body("English text") },
          { languageCode: "pl", value: body("Polski tekst") },
          { languageCode: "de", value: body("   ") },
        ],
        effectiveAt: null,
        summary: [
          { languageCode: "pl", value: "Zmiany" },
          { languageCode: "fr", value: "   " },
        ],
        termsAction: "inform",
        title: [
          { languageCode: "pl", value: "Regulamin" },
          { languageCode: "en", value: "Terms" },
        ],
      }),
    ).toEqual([
      {
        acceptanceLabel: "I accept",
        body: body("English text"),
        languageCode: "en",
        summary: "",
        title: "Terms",
      },
      {
        acceptanceLabel: "",
        body: body("Polski tekst"),
        languageCode: "pl",
        summary: "Zmiany",
        title: "Regulamin",
      },
    ]);
  });

  it("gives a language with only a title an empty body", () => {
    expect(
      legalTranslationsOf({
        acceptanceLabel: [],
        body: [],
        effectiveAt: null,
        summary: [],
        termsAction: "require",
        title: [{ languageCode: "en", value: "Terms" }],
      }),
    ).toEqual([
      {
        acceptanceLabel: "",
        body: EMPTY,
        languageCode: "en",
        summary: "",
        title: "Terms",
      },
    ]);
  });
});
