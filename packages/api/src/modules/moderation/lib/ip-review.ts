import { isIP } from "node:net";

/** Exclude loopback, unspecified and mapped loopback fallback values. */
export const reviewAddress = (raw: null | string): null | string => {
  if (!raw || raw.includes("%")) return null;
  if (isIP(raw) === 4) {
    return raw.startsWith("127.") || raw === "0.0.0.0" ? null : raw;
  }
  if (isIP(raw) !== 6) return null;
  const normalized = new URL("http://[" + raw + "]").hostname.slice(1, -1);
  if (normalized === "::" || normalized === "::1") return null;
  if (normalized.startsWith("::ffff:")) {
    const suffix = normalized.slice(7).split(":");
    const bytes = suffix.flatMap(part => {
      const n = Number.parseInt(part, 16);

      return [n >> 8, n & 255];
    });

    return reviewAddress(bytes.join("."));
  }

  return normalized;
};

export const maskAddress = (ip: string): string => {
  if (isIP(ip) === 4) return ip.split(".").slice(0, 3).join(".") + ".×";

  return (ip.split("::")[0] ?? "").split(":").slice(0, 3).join(":") + ":…";
};
