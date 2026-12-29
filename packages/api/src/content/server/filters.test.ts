import { afterEach, describe, expect, it, vi } from "vitest";

import { hasLink } from "./filters";

describe("member media in the link filter", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it.each([
    ["/uploads/photo.jpg", false],
    ["https://site.example/uploads/photo.jpg", false],
    ["https://api.example/api/files/4", false],
    ["//other.example/photo.jpg", true],
    ["https://site.example.other.example/photo.jpg", true],
  ] as const)("checks %s by origin", (src, flagged) => {
    vi.stubEnv("VITNODE_WEB_URL", "https://site.example");
    vi.stubEnv("VITNODE_API_URL", "https://api.example");
    expect(
      hasLink({ type: "doc", content: [{ type: "image", attrs: { src } }] }),
    ).toBe(flagged);
  });
  it("still checks a link or caption alongside an upload", () => {
    expect(
      hasLink({ src: "/image", caption: "Visit https://other.example" }),
    ).toBe(true);
    expect(hasLink({ src: "/image", href: "https://other.example" })).toBe(
      true,
    );
  });
});
