import type { Context, Next } from "hono";

import { describe, expect, it } from "vitest";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_push_subscriptions } from "@/database/push-subscriptions";
import { revokeDeviceRoute } from "@/modules/users/routes/revoke-device.route";
import {
  createSessionWorld,
  fakeSession,
  sessionCookies,
} from "@/tests/sessions";

import {
  deletePushSubscriptionRoute,
  savePushSubscriptionRoute,
  sendTestPushRoute,
} from "./push.route";

const LAPTOP = { id: 3, publicId: "laptop" };
const PHONE = { id: 4, publicId: "phone" };
const memberOnLaptop = fakeSession(7, LAPTOP);
const memberOnPhone = fakeSession(7, PHONE);
const otherOnPhone = fakeSession(8, PHONE);

// RFC 8291's receiver keys: a valid P-256 point and 16-byte secret.
const KEYS = {
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  p256dh:
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
};

const subscription = (id: number, userId: number, deviceId: number) => ({
  auth: KEYS.auth,
  consecutiveFailures: 0,
  createdAt: new Date(0),
  deviceId,
  endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
  id,
  lastSuccessAt: null,
  p256dh: KEYS.p256dh,
  userId,
});

const setup = async ({ pushOn = true } = {}) => {
  const world = await createSessionWorld({
    extraTables: [
      [
        core_push_subscriptions,
        [subscription(1, 7, LAPTOP.id), subscription(2, 8, PHONE.id)],
      ],
    ],
    sessions: [memberOnLaptop, memberOnPhone, otherOnPhone],
  });
  world.app.use("*", async (c: Context<EnvVitNode>, next: Next) => {
    c.set("core", {
      ...c.get("core"),
      notificationPush: pushOn ? { subject: "mailto:admin@example.com" } : null,
    });
    await next();
  });
  for (const route of [
    savePushSubscriptionRoute,
    deletePushSubscriptionRoute,
    sendTestPushRoute,
    revokeDeviceRoute,
  ]) {
    world.app.openapi(route.route, route.handler);
  }

  const call = async (
    method: string,
    path: string,
    session?: typeof memberOnLaptop,
    body?: object,
  ) =>
    await world.app.request(path, {
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        "content-type": "application/json",
        ...(session ? { cookie: sessionCookies(session, "user") } : {}),
      },
      method,
    });
  const subscriptionIds = () =>
    world.rows(core_push_subscriptions).map(row => row.id);

  return { ...world, call, subscriptionIds };
};

describe("push subscription routes", () => {
  it.each([
    ["POST", "/push/subscriptions"],
    ["DELETE", "/push/subscriptions/1"],
    ["POST", "/push/test"],
  ])("answers 401 to %s %s without a session", async (method, path) => {
    const { call, subscriptionIds } = await setup();

    const response = await call(method, path, undefined, {
      endpoint: "https://fcm.googleapis.com/fcm/send/new",
      keys: KEYS,
    });

    expect(response.status).toBe(401);
    expect(subscriptionIds()).toEqual([1, 2]);
  });

  it("never removes another member's subscription", async () => {
    const { call, subscriptionIds } = await setup();

    const response = await call(
      "DELETE",
      "/push/subscriptions/2",
      memberOnLaptop,
    );

    expect(response.status).toBe(404);
    expect(subscriptionIds()).toEqual([1, 2]);
  });

  it.each([
    ["an endpoint outside the push services", "https://127.0.0.1/x", KEYS],
    [
      "keys that are not a P-256 point",
      "https://fcm.googleapis.com/fcm/send/new",
      { auth: KEYS.auth, p256dh: `BA${"A".repeat(85)}` },
    ],
  ])("refuses %s", async (_, endpoint, keys) => {
    const { call, subscriptionIds } = await setup();

    const response = await call("POST", "/push/subscriptions", memberOnLaptop, {
      endpoint,
      keys,
    });

    expect(response.status).toBe(400);
    expect(subscriptionIds()).toEqual([1, 2]);
  });

  it("refuses to subscribe while push is not configured", async () => {
    const { call, subscriptionIds } = await setup({ pushOn: false });

    const response = await call("POST", "/push/subscriptions", memberOnLaptop, {
      endpoint: "https://fcm.googleapis.com/fcm/send/new",
      keys: KEYS,
    });

    expect(response.status).toBe(409);
    expect(subscriptionIds()).toEqual([1, 2]);
  });

  it("removes a device's subscriptions when the device is signed out", async () => {
    const { app, subscriptionIds } = await setup();

    const response = await app.request(`/devices/${LAPTOP.publicId}`, {
      headers: { cookie: sessionCookies(memberOnPhone, "user") },
      method: "DELETE",
    });

    expect(response.status).toBe(200);
    expect(subscriptionIds()).toEqual([2]);
  });
});
