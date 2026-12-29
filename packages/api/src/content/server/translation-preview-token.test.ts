import { describe, expect, it } from "vitest";

import { testArticleContentType } from "@/tests/content-fixtures";

import {
  createContentPreviewToken,
  verifyContentPreviewToken,
} from "./preview-token";

const SECRET = "a".repeat(64);
const PLUGIN_ID = "@vitnode/example";

const mint = (overrides: Record<string, unknown> = {}) =>
  createContentPreviewToken({
    definition: testArticleContentType,
    itemId: 7,
    pluginId: PLUGIN_ID,
    revisionId: 11,
    secret: SECRET,
    version: 3,
    ...overrides,
  });

const verify = (token: string, overrides: Record<string, unknown> = {}) =>
  verifyContentPreviewToken({
    definition: testArticleContentType,
    pluginId: PLUGIN_ID,
    secret: SECRET,
    token,
    ...overrides,
  });

describe("locale binding", () => {
  it("round-trips both frozen revisions", () => {
    const { token } = mint({
      languageId: 2,
      locale: "pl",
      translationRevisionId: 55,
    });

    const payload = verify(token, { locale: "pl" });

    expect(payload).toMatchObject({ l: "pl", lid: 2, r: 11, tr: 55 });
  });

  it("refuses a token minted for another locale", () => {
    const { token } = mint({
      languageId: 2,
      locale: "pl",
      translationRevisionId: 55,
    });

    expect(verify(token, { locale: "en" })).toBeNull();
  });

  it("refuses a locale-scoped read with a base token", () => {
    expect(verify(mint().token, { locale: "pl" })).toBeNull();
  });

  it("refuses a locale token on a base read", () => {
    const { token } = mint({ languageId: 2, locale: "pl" });

    expect(verify(token)).toBeNull();
  });

  it("matches the locale case-insensitively", () => {
    const { token } = mint({ languageId: 2, locale: "pl" });

    expect(verify(token, { locale: "PL" })).not.toBeNull();
  });

  it("carries no locale keys at all on a base token", () => {
    const payload = verify(mint().token);

    expect(payload).not.toHaveProperty("l");
    expect(payload).not.toHaveProperty("tr");
  });

  it("defaults the translation revision to 0 when there is none to freeze", () => {
    const { token } = mint({ languageId: 2, locale: "pl" });

    expect(verify(token, { locale: "pl" })?.tr).toBe(0);
  });
});

describe("tampering", () => {
  it("rejects a token whose locale was edited", () => {
    const { token } = mint({ languageId: 2, locale: "pl" });
    const [payload, signature] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({
        ...(JSON.parse(Buffer.from(payload, "base64url").toString()) as Record<
          string,
          unknown
        >),
        l: "en",
      }),
    ).toString("base64url");

    expect(verify(`${forged}.${signature}`, { locale: "en" })).toBeNull();
  });
});
