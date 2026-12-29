import { describe, expect, it } from "vitest";

import {
  decodeSsoAssertion,
  encodeSsoAssertion,
  readSsoAssertion,
} from "./sso-assertion";

describe("reading an OpenID 2.0 answer from an address", () => {
  it("keeps every value exactly as it was sent, and nothing else", () => {
    const assertion = readSsoAssertion(
      new URLSearchParams(
        "state=s&utm_source=x&openid.assoc_handle=12345678901234567890&openid.sig=a%2Bb%2Fc%3D&openid.empty=",
      ),
    );

    expect(assertion).toEqual({
      "openid.assoc_handle": "12345678901234567890",
      "openid.empty": "",
      "openid.sig": "a+b/c=",
    });
    expect(decodeSsoAssertion(encodeSsoAssertion(assertion ?? {}))).toEqual(
      assertion,
    );
  });

  it.each([
    ["nothing of it", "state=s"],
    ["a repeated field", "openid.sig=a&openid.sig=a"],
    ["an odd name", "openid.a%0Ab=1"],
    ["a very long value", `openid.sig=${"a".repeat(2049)}`],
    [
      "too many fields",
      Array.from({ length: 33 }, (_, i) => `openid.f${i}=1`).join("&"),
    ],
    [
      "too much in all",
      Array.from(
        { length: 5 },
        (_, i) => `openid.f${i}=${"a".repeat(2000)}`,
      ).join("&"),
    ],
  ])("refuses %s", (_, query) => {
    expect(readSsoAssertion(new URLSearchParams(query))).toBeNull();
  });
});
