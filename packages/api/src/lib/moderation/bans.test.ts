import { describe, expect, it } from "vitest";

import type { BanRule } from "./bans";

import { findMatchingBan, normalizeBanValue } from "./bans";

const rule = (overrides: Partial<BanRule> & Pick<BanRule, "kind" | "value">) =>
  ({ expiresAt: null, id: 1, scope: "all", ...overrides }) satisfies BanRule;

describe("normalizeBanValue", () => {
  it.each([
    ["ip", "203.0.113.7", "203.0.113.7/32"],
    ["ip", "203.0.113.77/24", "203.0.113.0/24"],
    ["ip", "::ffff:203.0.113.7", "203.0.113.7/32"],
    ["ip", "2001:DB8:0:0:1::1", "2001:db8::/64"],
    ["ip", "2001:db8::1/128", "2001:db8::1/128"],
    ["email", " A.B+x@GMail.com ", "ab@gmail.com"],
    ["email_domain", "@Mailinator.COM", "mailinator.com"],
  ] as const)("normalizes %s %s", (kind, value, expected) => {
    expect(normalizeBanValue(kind, value)).toBe(expected);
  });

  it.each([
    ["ip", "203.0.113.256"],
    ["ip", "203.0.113.7/33"],
    ["ip", "2001:db8::1::2"],
    ["ip", "01.2.3.4"],
    ["email", "not-an-email"],
    ["email_domain", "localhost"],
  ] as const)("rejects %s %s", (kind, value) => {
    expect(normalizeBanValue(kind, value)).toBeNull();
  });
});

describe("findMatchingBan", () => {
  const now = new Date("2026-12-12T12:00:00Z");

  it.each([
    [
      "an IPv4 range",
      rule({ kind: "ip", value: "203.0.113.0/24" }),
      { ip: "203.0.113.9" },
    ],
    [
      "an IPv4-mapped visitor",
      rule({ kind: "ip", value: "203.0.113.0/24" }),
      { ip: "::ffff:203.0.113.9" },
    ],
    [
      "another address in the same IPv6 /64",
      rule({ kind: "ip", value: "2001:db8::/64" }),
      { ip: "2001:db8::abcd:1" },
    ],
    [
      "a canonical email",
      rule({ kind: "email", value: "ab@gmail.com" }),
      { email: "a.b+x@gmail.com" },
    ],
    [
      "a domain",
      rule({ kind: "email_domain", value: "example.com" }),
      { email: "x@example.com" },
    ],
    [
      "a subdomain",
      rule({ kind: "email_domain", value: "example.com" }),
      { email: "x@mail.example.com" },
    ],
  ])("matches %s", (_label, ban, subject) => {
    expect(findMatchingBan([ban], subject, "sign_up", now)).toBe(ban);
  });

  it.each([
    [
      "an address outside the range",
      rule({ kind: "ip", value: "203.0.113.0/24" }),
      { ip: "203.0.114.1" },
    ],
    [
      "another IPv6 /64",
      rule({ kind: "ip", value: "2001:db8::/64" }),
      { ip: "2001:db8:0:1::1" },
    ],
    [
      "a domain that only ends alike",
      rule({ kind: "email_domain", value: "example.com" }),
      { email: "x@badexample.com" },
    ],
    [
      "an expired entry",
      rule({
        expiresAt: new Date("2026-12-12T11:59:59Z"),
        kind: "ip",
        value: "203.0.113.0/24",
      }),
      { ip: "203.0.113.9" },
    ],
  ])("does not match %s", (_label, ban, subject) => {
    expect(findMatchingBan([ban], subject, "sign_up", now)).toBeNull();
  });

  it("applies registration-only entries to sign-up alone, and email entries never to writes", () => {
    const registration = rule({
      kind: "ip",
      scope: "registration",
      value: "203.0.113.0/24",
    });
    const email = rule({ kind: "email", value: "ab@gmail.com" });
    const subject = { email: "ab@gmail.com", ip: "203.0.113.9" };

    expect(findMatchingBan([registration], subject, "sign_up", now)).toBe(
      registration,
    );
    expect(findMatchingBan([registration], subject, "sign_in", now)).toBeNull();
    expect(findMatchingBan([registration], subject, "write", now)).toBeNull();
    expect(findMatchingBan([email], subject, "sign_in", now)).toBe(email);
    expect(findMatchingBan([email], subject, "write", now)).toBeNull();
  });
});
