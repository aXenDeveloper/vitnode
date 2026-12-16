import { describe, expect, it } from "vitest";

import type {
  AdminIntegrations,
  AdminServiceSecret,
} from "@/views/admin/views/core/system/integrations/integrations-query";

import { serviceSecretChecks } from "./health";

const configured = (
  purpose: AdminServiceSecret["purpose"],
  patch: Partial<AdminServiceSecret> = {},
): AdminServiceSecret => ({
  mode: "dedicated",
  purpose,
  reason: null,
  rotation: "none",
  shared: false,
  status: "configured",
  ...patch,
});

const checks = (
  purposes: AdminServiceSecret[],
  revalidationOrigins = 0,
): string[] =>
  serviceSecretChecks({
    serviceSecrets: { purposes, revalidationOrigins },
  } as AdminIntegrations).map(check => `${check.tone}:${check.message.key}`);

describe("serviceSecretChecks", () => {
  it("is quiet when every key is its own and current", () => {
    expect(
      checks(
        [
          configured("cron"),
          configured("revalidation"),
          configured("internal"),
        ],
        2,
      ),
    ).toEqual([]);
  });

  it("does not ask for a revalidation key nobody uses", () => {
    expect(
      checks([
        configured("cron"),
        configured("revalidation", { reason: "not_set", status: "missing" }),
        configured("internal"),
      ]),
    ).toEqual([]);
  });

  it("is critical when front ends are listed but cannot be told", () => {
    expect(
      checks(
        [
          configured("revalidation", {
            reason: "placeholder",
            status: "invalid",
          }),
        ],
        1,
      ),
    ).toEqual(["critical:site.secrets_revalidation"]);
  });

  it("warns about the shared legacy secret", () => {
    expect(
      checks([configured("cron", { mode: "legacy", shared: true })]),
    ).toEqual(["warn:site.secrets_legacy"]);
  });

  it("warns when forwarding is degraded by an invalid key", () => {
    expect(
      checks([
        configured("internal", { reason: "malformed", status: "invalid" }),
      ]),
    ).toEqual(["warn:site.secrets_forwarding"]);
  });

  it("asks for an expired previous key to be removed", () => {
    expect(checks([configured("cron", { rotation: "expired" })])).toEqual([
      "warn:site.secrets_previous_expired",
    ]);
  });
});
