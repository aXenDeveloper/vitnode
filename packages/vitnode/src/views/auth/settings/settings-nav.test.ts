import { describe, expect, it } from "vitest";

import { visibleSettingsNavItems } from "./settings-nav";

describe("visibleSettingsNavItems", () => {
  it("always shows Security, which hosts two-factor sign-in", () => {
    expect(visibleSettingsNavItems({}).map(item => item.key)).toEqual([
      "overview",
      "notifications",
      "devices",
      "memberships",
      "security",
      "standing",
      "privacy",
    ]);
  });

  it("shows Connected accounts for integrations without SSO", () => {
    expect(
      visibleSettingsNavItems({ integrations: true }).map(item => item.key),
    ).toContain("sso");
  });

  it("shows Connected accounts when an SSO provider is configured", () => {
    expect(
      visibleSettingsNavItems({
        sso: [{ id: "google", name: "Google" }],
      }).map(item => item.key),
    ).toEqual([
      "overview",
      "notifications",
      "devices",
      "memberships",
      "security",
      "sso",
      "standing",
      "privacy",
    ]);
    expect(visibleSettingsNavItems({ sso: [] }).map(item => item.key)).toEqual([
      "overview",
      "notifications",
      "devices",
      "memberships",
      "security",
      "standing",
      "privacy",
    ]);
  });

  it("shows AI usage only while the site has an AI model configured", () => {
    expect(
      visibleSettingsNavItems({
        ai: { models: [{ id: "fast" }] },
      }).map(item => item.key),
    ).toEqual([
      "overview",
      "notifications",
      "devices",
      "memberships",
      "security",
      "ai",
      "standing",
      "privacy",
    ]);
    expect(
      visibleSettingsNavItems({ ai: { models: [] } }).map(item => item.key),
    ).toEqual([
      "overview",
      "notifications",
      "devices",
      "memberships",
      "security",
      "standing",
      "privacy",
    ]);
  });

  it("hides AI usage from a member without any AI feature", () => {
    expect(
      visibleSettingsNavItems({
        ai: { models: [{ id: "fast" }] },
        aiFeatures: false,
      }).map(item => item.key),
    ).toEqual([
      "overview",
      "notifications",
      "devices",
      "memberships",
      "security",
      "standing",
      "privacy",
    ]);
  });
});
