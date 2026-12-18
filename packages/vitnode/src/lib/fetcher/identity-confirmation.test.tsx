import { afterEach, describe, expect, it, vi } from "vitest";

import {
  registerIdentityConfirmationHost,
  withIdentityConfirmation,
} from "./identity-confirmation";

const route = { module: "users", path: "/change_email" };
const challenge = (method: string) =>
  Response.json(
    { code: "IDENTITY_CONFIRMATION_REQUIRED", methods: [method] },
    { status: 403 },
  );

describe("identity confirmation", () => {
  afterEach(() => {
    vi.doUnmock("@vitnode/api/lib/mfa/errors");
  });

  it("preserves the original 403 when the validator chunk fails to load", async () => {
    vi.doMock("@vitnode/api/lib/mfa/errors", () => {
      throw new Error("chunk unavailable");
    });
    const response = challenge("totp");
    const send = vi.fn(async () => response);
    const host = vi.fn(async () => "confirmed" as const);
    const unregister = registerIdentityConfirmationHost(host);
    try {
      expect(await withIdentityConfirmation(route, send)).toBe(response);
      expect(response.bodyUsed).toBe(false);
      expect(host).not.toHaveBeenCalled();
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      unregister();
    }
  });

  it("only prompts for validated methods and retries once after confirmation", async () => {
    const host = vi.fn(async () => "confirmed" as const);
    const unregister = registerIdentityConfirmationHost(host);
    try {
      const invalid = challenge("unknown");
      expect(await withIdentityConfirmation(route, async () => invalid)).toBe(
        invalid,
      );
      expect(host).not.toHaveBeenCalled();

      const send = vi.fn(async () => challenge("totp"));
      expect((await withIdentityConfirmation(route, send)).status).toBe(403);
      expect(host).toHaveBeenCalledExactlyOnceWith({
        methods: ["totp"],
        session: "user",
      });
      expect(send).toHaveBeenCalledTimes(2);
    } finally {
      unregister();
    }
  });
});
