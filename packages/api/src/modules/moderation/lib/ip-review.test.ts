import { describe, expect, it } from "vitest";

import { maskAddress, reviewAddress } from "./ip-review";

describe("member IP review", () => {
  it.each([
    "",
    "::",
    "0.0.0.0",
    "127.1.2.3",
    "::ffff:127.0.0.1",
    "::1",
    "unknown",
    "example.org",
    "fe80::a%2",
  ])("excludes %s", value => {
    expect(reviewAddress(value)).toBeNull();
  });

  it("normalizes addresses before masking", () => {
    expect(reviewAddress("::FFFF:c000:20b")).toBe("192.0.2.11");
    expect(reviewAddress("2001:0DB8:0:0::1")).toBe("2001:db8::1");
    expect(maskAddress("192.0.2.11")).toBe("192.0.2.×");
    expect(maskAddress("2001:db8::a")).toBe("2001:db8:…");
  });
});
