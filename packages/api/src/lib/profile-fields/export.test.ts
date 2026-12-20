import { describe, expect, it } from "vitest";

import { exportProfileFieldAnswers } from "./export";

const row = {
  audience: "public",
  fieldAudience: "public",
  key: "custom.website",
  label: [
    { languageCode: "en", value: "Website" },
    { languageCode: "pl", value: "Strona" },
  ],
  settings: {},
  status: "active",
  type: "url",
  updatedAt: new Date("2026-12-01T10:00:00.000Z"),
  value: "https://a.example/",
};

describe("exportProfileFieldAnswers", () => {
  it("keys answers by field key, in the member's language, without staff-only fields", () => {
    expect(
      exportProfileFieldAnswers(
        [
          row,
          {
            ...row,
            key: "custom.language",
            label: [{ languageCode: "en", value: "Favorite language" }],
            settings: {
              options: [
                {
                  archived: true,
                  id: "rust",
                  label: [{ languageCode: "pl", value: "Rust (PL)" }],
                },
              ],
            },
            type: "select",
            value: "rust",
          },
          { ...row, fieldAudience: "staff", key: "custom.note", value: "VIP" },
        ],
        "pl",
      ),
    ).toEqual({
      "custom.language": expect.objectContaining({
        choices: ["Rust (PL)"],
        label: "Favorite language",
        value: "rust",
      }),
      "custom.website": {
        fieldStatus: "active",
        label: "Strona",
        type: "url",
        updatedAt: "2026-12-01T10:00:00.000Z",
        value: "https://a.example/",
        visibleTo: "public",
      },
    });
  });
});
