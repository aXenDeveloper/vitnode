import {
  canonicalizeEmail,
  normalizeEmailAddress,
} from "@/lib/email-canonical";

import type { ParsedIp } from "./ip-range";

import { formatIpRange, ipInRange, parseIp, parseIpRange } from "./ip-range";

/** What a ban entry matches: an IP address or range, one email address, or an email domain. */
export const BAN_KINDS = ["ip", "email", "email_domain"] as const;

export type BanKind = (typeof BAN_KINDS)[number];

/**
 * How far a ban reaches. `registration` blocks creating an account only;
 * `all` also blocks signing in and, for IP bans, every write a signed-in
 * member makes.
 */
export const BAN_SCOPES = ["registration", "all"] as const;

export type BanScope = (typeof BAN_SCOPES)[number];

/** Where a ban is checked. */
export type BanStage = "sign_in" | "sign_up" | "write";

export const BAN_LIMITS = {
  valueMaxLength: 320,
  reasonMaxLength: 500,
  /** At most this many IPs per "Suspend and ban". */
  maxIpsPerSanction: 20,
} as const;

/** The error code every ban hit answers with. It never says which rule matched. */
export const BANNED_ERROR = "banned";

/** One ban entry as the matcher needs it. */
export interface BanRule {
  expiresAt: Date | null;
  id: number;
  kind: BanKind;
  scope: BanScope;
  value: string;
}

const DOMAIN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;

const normalizeDomain = (value: string): null | string => {
  const domain = value
    .trim()
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/\.$/, "");

  return DOMAIN.test(domain) ? domain : null;
};

const EMAIL = /^[^\s@]+@[^\s@]+$/;

/**
 * The stored form of a ban value, or `null` when it is not valid for `kind`:
 * a CIDR range with its host bits cleared, a canonical email address (so
 * `a.b+x@gmail.com` and `ab@gmail.com` are one entry), or a lowercase domain
 * without `@`.
 */
export const normalizeBanValue = (
  kind: BanKind,
  value: string,
): null | string => {
  if (value.length > BAN_LIMITS.valueMaxLength) return null;

  switch (kind) {
    case "email": {
      const email = normalizeEmailAddress(value);
      if (!EMAIL.test(email)) return null;
      if (!normalizeDomain(email.slice(email.lastIndexOf("@") + 1))) {
        return null;
      }

      return canonicalizeEmail(email);
    }
    case "email_domain":
      return normalizeDomain(value);
    case "ip": {
      const range = parseIpRange(value);

      return range ? formatIpRange(range) : null;
    }
  }
};

const banAppliesAt = (
  rule: Pick<BanRule, "kind" | "scope">,
  stage: BanStage,
): boolean => {
  switch (stage) {
    case "sign_in":
      return rule.scope === "all";
    case "sign_up":
      return true;
    case "write":
      return rule.kind === "ip" && rule.scope === "all";
  }
};

/** What a request is checked with. Either part may be missing. */
export interface BanSubject {
  email?: null | string;
  ip?: null | string;
}

interface PreparedSubject {
  domain: null | string;
  email: null | string;
  ip: null | ParsedIp;
}

const prepareSubject = ({ email, ip }: BanSubject): PreparedSubject => {
  const normalized = email ? normalizeEmailAddress(email) : null;
  const at = normalized ? normalized.lastIndexOf("@") : -1;

  return {
    domain: normalized && at > 0 ? normalized.slice(at + 1) : null,
    email: normalized ? canonicalizeEmail(normalized) : null,
    ip: ip ? parseIp(ip) : null,
  };
};

const ruleMatches = (rule: BanRule, subject: PreparedSubject): boolean => {
  switch (rule.kind) {
    case "email":
      return subject.email !== null && subject.email === rule.value;
    case "email_domain":
      return (
        subject.domain !== null &&
        (subject.domain === rule.value ||
          subject.domain.endsWith(`.${rule.value}`))
      );
    case "ip": {
      if (!subject.ip) return false;
      const range = parseIpRange(rule.value);

      return range !== null && ipInRange(subject.ip, range);
    }
  }
};

/**
 * The first rule that blocks `subject` at `stage` and `now`, or `null`.
 * Expired rules never match. Domains match their subdomains too: banning
 * `example.com` also bans `mail.example.com`. Pure, so it runs anywhere.
 */
export const findMatchingBan = <T extends BanRule>(
  rules: readonly T[],
  subject: BanSubject,
  stage: BanStage,
  now: Date = new Date(),
): null | T => {
  const prepared = prepareSubject(subject);

  return (
    rules.find(
      rule =>
        (rule.expiresAt === null || rule.expiresAt.getTime() > now.getTime()) &&
        banAppliesAt(rule, stage) &&
        ruleMatches(rule, prepared),
    ) ?? null
  );
};
