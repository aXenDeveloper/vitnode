import { expect, it } from "vitest";

import { isIntegrationState } from "./contract";

it("only recognises complete integration states", () => {
  const nonce = "0a".repeat(32);
  expect(isIntegrationState("iu_" + nonce)).toBe(true);
  expect(isIntegrationState("cl_" + nonce)).toBe(false);
  expect(isIntegrationState(nonce)).toBe(false);
  expect(isIntegrationState("iu_")).toBe(false);
  expect(isIntegrationState("iu_" + nonce + "b")).toBe(false);
  expect(isIntegrationState()).toBe(false);
});
