import { vi } from "vitest";

import {
  LEGACY_SERVICE_SECRET_ENV,
  SERVICE_SECRET_ENV_NAMES,
} from "@/lib/service-secrets.server";

const keyOf = (byte: number): string =>
  Buffer.alloc(32, byte).toString("base64url");

/** Distinct, valid, obviously fake keys. Never real credentials. */
export const TEST_SERVICE_KEYS = {
  cron: keyOf(0x11),
  cronNext: keyOf(0x12),
  internal: keyOf(0x21),
  internalNext: keyOf(0x22),
  revalidation: keyOf(0x31),
  revalidationNext: keyOf(0x32),
} as const;

/**
 * Replaces every service-key variable: the ones given are set, all others
 * (the legacy `CRON_SECRET` included) are removed. Undo with
 * `vi.unstubAllEnvs()`.
 */
export const stubServiceSecretEnv = (
  values: Record<string, string | undefined>,
): void => {
  for (const name of [...SERVICE_SECRET_ENV_NAMES, LEGACY_SERVICE_SECRET_ENV]) {
    vi.stubEnv(name, undefined);
  }
  for (const [name, value] of Object.entries(values)) {
    vi.stubEnv(name, value);
  }
};
