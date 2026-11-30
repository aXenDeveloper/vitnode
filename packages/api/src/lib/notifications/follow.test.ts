import { describe, expect, it } from "vitest";

import { resolveFollowPreferences } from "./follow";

describe("resolveFollowPreferences", () => {
  const DEFAULTS = {
    autoFollowOnReply: false,
    defaultDelivery: { email: "none", inApp: true },
    followEmailEnabled: true,
  };

  it.each<[string, Parameters<typeof resolveFollowPreferences>[0], unknown]>([
    ["no state row", undefined, DEFAULTS],
    ["an empty stored value", null, DEFAULTS],
    [
      "a row that only turned auto-follow on",
      { autoFollowOnReply: true },
      { ...DEFAULTS, autoFollowOnReply: true },
    ],
    [
      "a row that only muted follow email",
      { emailEnabled: false },
      { ...DEFAULTS, followEmailEnabled: false },
    ],
    [
      "a partial delivery",
      { defaultDelivery: { email: "weekly" } },
      { ...DEFAULTS, defaultDelivery: { email: "weekly", inApp: true } },
    ],
    [
      "values of the wrong shape",
      {
        autoFollowOnReply: "yes",
        defaultDelivery: { email: "hourly", inApp: 1 },
        emailEnabled: "no",
      },
      DEFAULTS,
    ],
    [
      "a complete row",
      {
        autoFollowOnReply: true,
        defaultDelivery: { email: "daily", inApp: false },
        emailEnabled: false,
      },
      {
        autoFollowOnReply: true,
        defaultDelivery: { email: "daily", inApp: false },
        followEmailEnabled: false,
      },
    ],
  ])("reads %s", (_, stored, expected) => {
    expect(resolveFollowPreferences(stored)).toEqual(expected);
  });
});
