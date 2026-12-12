import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  resolveNotificationChannels,
  resolveRecipientNotificationChannels,
} from "./preferences";
import { buildNotificationType } from "./registry";

const type = buildNotificationType({
  category: "social",
  defaults: { email: "daily", inApp: true },
  email: true,
  id: "blog.comment",
  label: "x",
  present: () => ({ title: "t" }),
  schema: z.object({}),
  version: 1,
});
const mandatory = { ...type, mandatory: true };
const noEmail = {
  ...type,
  defaults: { email: "none" as const, inApp: true },
  email: false,
};

const resolve = (
  args: Partial<Parameters<typeof resolveNotificationChannels>[0]>,
) =>
  resolveNotificationChannels({
    definition: type,
    emailConfigured: true,
    pushConfigured: true,
    ...args,
  });

describe("resolveNotificationChannels", () => {
  it("falls back from the user, to the installation, to the type", () => {
    expect(resolve({})).toEqual({ email: "daily", inApp: true, push: true });
    expect(resolve({ policy: { email: "weekly", inApp: false } })).toEqual({
      email: "weekly",
      inApp: false,
      push: true,
    });
    expect(
      resolve({
        policy: { email: "weekly", inApp: false },
        preference: { email: "immediate", inApp: true },
      }),
    ).toEqual({ email: "immediate", inApp: true, push: true });
  });

  it("lets installation policy beat everything but mandatory types", () => {
    expect(
      resolve({ policy: { enabled: false }, preference: { inApp: true } }),
    ).toEqual({
      email: "none",
      inApp: false,
      push: false,
    });
    expect(
      resolve({
        definition: mandatory,
        policy: { enabled: false },
      }),
    ).toEqual({ email: "daily", inApp: true, push: true });
  });

  it("only offers email where the type, installation and policy all allow it", () => {
    expect(
      resolve({ emailConfigured: false, preference: { email: "immediate" } })
        .email,
    ).toBe("none");
    expect(resolve({ policy: { allowEmail: false } }).email).toBe("none");
    expect(
      resolve({ definition: noEmail, preference: { email: "daily" } }).email,
    ).toBe("none");
  });

  it("keeps email independent from the in-app choice", () => {
    expect(resolve({ preference: { inApp: false } })).toEqual({
      email: "daily",
      inApp: false,
      push: true,
    });
  });

  it("ignores the member's own choice when the type is locked for members", () => {
    expect(
      resolve({
        policy: { email: "weekly", inApp: false, memberCanEdit: false },
        preference: { email: "immediate", inApp: true },
      }),
    ).toEqual({ email: "weekly", inApp: false, push: true });
  });

  it("keeps a type out of the notification list when in-app is disabled", () => {
    expect(
      resolve({
        policy: { allowInApp: false },
        preference: { inApp: true },
      }),
    ).toEqual({ email: "daily", inApp: false, push: true });
    expect(
      resolve({ definition: mandatory, policy: { allowInApp: false } }).inApp,
    ).toBe(true);
  });

  it("offers push unless the installation disables it, and lets members turn it off", () => {
    expect(resolve({}).push).toBe(true);
    expect(resolve({ preference: { push: false } }).push).toBe(false);
    expect(
      resolve({ policy: { allowPush: false }, preference: { push: true } })
        .push,
    ).toBe(false);
    expect(
      resolve({ policy: { memberCanEdit: false }, preference: { push: false } })
        .push,
    ).toBe(true);
  });

  it("never offers push while push is not configured", () => {
    expect(
      resolve({ preference: { push: true }, pushConfigured: false }).push,
    ).toBe(false);
    expect(resolve({ definition: mandatory, pushConfigured: false }).push).toBe(
      false,
    );
  });
});

describe("resolveRecipientNotificationChannels", () => {
  const followable = buildNotificationType({
    category: "content",
    defaults: { email: "none", inApp: true },
    email: true,
    id: "forum.topic_reply",
    label: "x",
    present: () => ({ title: "t" }),
    schema: z.object({}),
    version: 1,
  });
  const since = new Date("2026-11-30T12:00:00.000Z");
  const before = new Date("2026-11-30T11:00:00.000Z");
  const after = new Date("2026-11-30T13:00:00.000Z");
  const OFF = { email: "none", inApp: false, push: false };

  type Args = Parameters<typeof resolveRecipientNotificationChannels>[0];

  const withFollow = (args: {
    emailConfigured?: boolean;
    emailEnabled?: boolean;
    only?: boolean;
    policy?: Args["policy"];
    preference?: Args["preference"];
    row?: NonNullable<Args["follow"]>["row"];
  }) => {
    const {
      emailConfigured = true,
      emailEnabled = true,
      only = true,
      policy,
      preference,
    } = args;
    // `row: undefined` is a case of its own: no active follow.
    const row =
      "row" in args
        ? args.row
        : { email: "daily" as const, followedAt: before, inApp: true };

    return resolveRecipientNotificationChannels({
      definition: followable,
      emailConfigured,
      follow: {
        context: { contentTypeId: "forum.topic", itemId: "7", only, since },
        emailEnabled,
        row,
      },
      policy,
      preference,
      pushConfigured: true,
    });
  };

  it("is resolveNotificationChannels without a follow context", () => {
    const args = {
      definition: followable,
      emailConfigured: true,
      preference: { email: "weekly", inApp: false },
      pushConfigured: true,
    } as const;

    expect(resolveRecipientNotificationChannels(args)).toEqual(
      resolveNotificationChannels(args),
    );
  });

  it.each<[string, Parameters<typeof withFollow>[0], unknown]>([
    [
      "a follower-only event uses the follow's delivery",
      {},
      { email: "daily", inApp: true, push: false },
    ],
    [
      "a follow started after the event counts for nothing",
      { row: { email: "daily", followedAt: after, inApp: true } },
      OFF,
    ],
    ["no active follow counts for nothing", { row: undefined }, OFF],
    [
      "a Silent follow delivers nothing",
      { row: { email: "none", followedAt: before, inApp: false } },
      OFF,
    ],
    [
      "a direct recipient gets in-app and email from the follow when their preferences leave them out",
      {
        only: false,
        preference: { email: "none", inApp: false },
        row: { email: "weekly", followedAt: before, inApp: true },
      },
      { email: "weekly", inApp: true, push: true },
    ],
    [
      "a direct recipient keeps their own email mode over the follow's",
      {
        only: false,
        preference: { email: "immediate", inApp: true },
        row: { email: "weekly", followedAt: before, inApp: false },
      },
      { email: "immediate", inApp: true, push: true },
    ],
    [
      "a direct recipient whose follow started later gets the direct channels only",
      {
        only: false,
        preference: { email: "none", inApp: false },
        row: { email: "immediate", followedAt: after, inApp: true },
      },
      { email: "none", inApp: false, push: true },
    ],
    [
      "a type the AdminCP disabled delivers nothing either way",
      { only: false, policy: { enabled: false } },
      OFF,
    ],
    [
      "no email adapter means no follow email",
      { emailConfigured: false },
      { email: "none", inApp: true, push: false },
    ],
    [
      "the account email mute silences follow email",
      { emailEnabled: false },
      { email: "none", inApp: true, push: false },
    ],
    [
      "the account email mute leaves a direct recipient's own email alone",
      {
        emailEnabled: false,
        only: false,
        preference: { email: "daily", inApp: false },
      },
      { email: "daily", inApp: true, push: true },
    ],
    [
      "a type without email in the AdminCP gives the follow none",
      { policy: { allowEmail: false } },
      { email: "none", inApp: true, push: false },
    ],
    [
      "a type kept out of the notification list gives the follow no in-app",
      { policy: { allowInApp: false } },
      { email: "daily", inApp: false, push: false },
    ],
    [
      "a locked type with in-app off turns the follow's in-app off",
      { policy: { inApp: false, memberCanEdit: false } },
      { email: "none", inApp: false, push: false },
    ],
    [
      "a locked email mode caps a more frequent follow",
      {
        policy: { email: "weekly", memberCanEdit: false },
        row: { email: "immediate", followedAt: before, inApp: true },
      },
      { email: "weekly", inApp: true, push: false },
    ],
    [
      "a locked email mode never raises a less frequent follow",
      { policy: { email: "immediate", memberCanEdit: false } },
      { email: "daily", inApp: true, push: false },
    ],
    [
      "a locked `none` email mode silences follow email",
      {
        policy: { email: "none", memberCanEdit: false },
        row: { email: "immediate", followedAt: before, inApp: true },
      },
      { email: "none", inApp: true, push: false },
    ],
  ])("%s", (_, args, expected) => {
    expect(withFollow(args)).toEqual(expected);
  });
});
