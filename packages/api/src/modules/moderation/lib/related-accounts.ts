import { isIP } from "node:net";

export const comparableRegistration = (ip: null | string): ip is string => {
  if (!ip || ip.includes("%")) return false;
  if (isIP(ip) === 4) return !ip.startsWith("127.") && ip !== "0.0.0.0";
  if (isIP(ip) !== 6) return false;
  const normalized = new URL("http://[" + ip + "]").hostname.slice(1, -1);

  return (
    normalized !== "::" &&
    normalized !== "::1" &&
    !normalized.startsWith("::ffff:")
  );
};

export interface LinkEvidence {
  browsers: number;
  last: number;
  registration: boolean;
}

export const collectSignals = (
  browsers: { at: Date; id: number }[],
  signups: { at: Date; id: number }[],
  signupAt: Date,
) => {
  const links = new Map<number, LinkEvidence>();
  for (const { id, at } of browsers) {
    const current = links.get(id);
    links.set(id, {
      browsers: (current?.browsers ?? 0) + 1,
      last: Math.max(current?.last ?? 0, at.getTime()),
      registration: false,
    });
  }
  for (const { id, at } of signups) {
    const current = links.get(id);
    links.set(id, {
      browsers: current?.browsers ?? 0,
      last: Math.max(current?.last ?? 0, signupAt.getTime(), at.getTime()),
      registration: true,
    });
  }

  return links;
};

export const reviewKey = (a: number, b: number, evidence: LinkEvidence) =>
  [
    Math.min(a, b),
    Math.max(a, b),
    evidence.browsers,
    evidence.registration ? 1 : 0,
    evidence.last,
  ].join(":");
