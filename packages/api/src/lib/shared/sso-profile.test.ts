import { describe, expect, it } from "vitest";

import { ssoConnectionIntentOfState } from "./sso-profile";

const SECRET = "0123456789abcdef".repeat(4);

describe("ssoConnectionIntentOfState", () => {
  it.each([
    ["ci_", "import"],
    ["cl_", "link"],
    ["cs_", "sync"],
  ])("reads the operation of a whole %s state", (prefix, intent) => {
    expect(ssoConnectionIntentOfState(`${prefix}${SECRET}`)).toBe(intent);
  });

  // 43 Base64URL characters, as a sign-in draws them.
  it.each(["ci_", "cl_", "cs_"])(
    "leaves a sign-in state that happens to start with %s alone",
    prefix => {
      const state = `${prefix}${"a".repeat(39)}A`;

      expect(state).toHaveLength(43);
      expect(ssoConnectionIntentOfState(state)).toBeNull();
    },
  );

  it.each([
    ["no state", undefined],
    ["an empty state", ""],
    ["an unknown prefix", `cx_${SECRET}`],
    ["no prefix", SECRET],
    ["63 characters", `cl_${SECRET.slice(1)}`],
    ["65 characters", `cl_${SECRET}0`],
    ["a character that is not hex", `cl_g${SECRET.slice(1)}`],
    ["uppercase hex", `cl_${SECRET.toUpperCase()}`],
    ["a trailing newline", `cl_${SECRET}\n`],
  ])("refuses %s", (_, state) => {
    expect(ssoConnectionIntentOfState(state)).toBeNull();
  });
});
