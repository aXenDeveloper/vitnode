import { useFormatter } from "use-intl";
import { z } from "zod";

import { deviceTimeZone } from "../settings/overview/time-zone-update";

export type MfaCodeKind = "recovery" | "totp";

const CODE_PATTERNS: Record<MfaCodeKind, RegExp> = {
  recovery: /^[A-Za-z2-7]{5}[\s-]?[A-Za-z2-7]{5}$/,
  totp: /^\d{6}$/,
};

export const mfaCodeSchema = (kind: MfaCodeKind, message: string) =>
  z.string().trim().regex(CODE_PATTERNS[kind], { error: message }).default("");

/** Formats when refused authenticator codes work again, on the member's own clock. */
export const useRetryTimeFormat = () => {
  const format = useFormatter();

  return (retryAt: Date | string): string =>
    format.dateTime(new Date(retryAt), {
      timeStyle: "short",
      timeZone: deviceTimeZone() ?? undefined,
    });
};
