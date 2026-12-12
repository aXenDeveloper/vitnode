import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import type { NotificationsContext } from "@/models/notifications/shared";

import { buildRoute } from "@/builders";
import { fromBase64Url } from "@/lib/push/encoding";
import { importPushReceiverKey } from "@/lib/push/encrypt";
import { isAllowedPushEndpoint } from "@/lib/push/send";
import { DeviceModel } from "@/models/device";
import {
  deletePushSubscriptions,
  listPushSubscriptions,
  loadVapidKeys,
  savePushSubscription,
} from "@/models/notifications/push";
import { sendTestPush } from "@/models/notifications/push-delivery";
import { isPushConfigured } from "@/models/notifications/shared";

import { requireNotificationUser } from "../lib/require-notification-user";
import {
  unauthorizedResponse,
  zodNotificationIdParams,
} from "../notifications.schema";

const PRIVATE = { "Cache-Control": "private, no-store" } as const;

const zodBase64Url = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[\w-]+={0,2}$/);

const zodPushSubscription = z.object({
  endpoint: z.url().max(2048),
  /** Sent by `PushSubscription.toJSON()`; push services enforce it themselves. */
  expirationTime: z.number().nullable().optional(),
  keys: z.object({ auth: zodBase64Url, p256dh: zodBase64Url }),
});

const zodPushSubscriptionView = z.object({
  browser: z.string(),
  createdAt: z.date(),
  current: z.boolean(),
  deviceType: z.enum(["desktop", "mobile", "tablet"]),
  id: z.number(),
  lastSuccessAt: z.date().nullable(),
  os: z.string(),
});

const pushOffResponse = {
  409: { description: "Push is not configured on this site" },
} as const;

const requirePush = (c: NotificationsContext) => {
  if (!isPushConfigured(c)) {
    throw new HTTPException(409, { message: "Push is not configured." });
  }
};

/** The device of this request; every signed-in request has one. */
const requireDevice = async (c: NotificationsContext) => {
  const device = await new DeviceModel(c).getExistingDeviceId();
  if (!device) throw new HTTPException(401, { message: "Unauthorized" });

  return device;
};

export const pushConfigRoute = buildRoute({
  route: {
    method: "get",
    description:
      "Whether this site sends web push, and the VAPID public key browsers subscribe with.",
    path: "/push/config",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              enabled: z.boolean(),
              publicKey: z.string().nullable(),
            }),
          },
        },
        description: "Push configuration",
      },
      ...unauthorizedResponse,
    },
  },
  handler: async c => {
    requireNotificationUser(c);
    if (!isPushConfigured(c)) {
      return c.json({ enabled: false, publicKey: null }, 200, PRIVATE);
    }

    return c.json(
      { enabled: true, publicKey: (await loadVapidKeys(c)).publicKey },
      200,
      PRIVATE,
    );
  },
});

export const savePushSubscriptionRoute = buildRoute({
  route: {
    method: "post",
    description:
      "Turn on push in this browser: store its push subscription for the signed-in member, bound to the current device.",
    path: "/push/subscriptions",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodPushSubscription } },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": { schema: z.object({ id: z.number() }) },
        },
        description: "Subscription saved",
      },
      400: { description: "Not a push service endpoint, or invalid keys" },
      ...pushOffResponse,
      ...unauthorizedResponse,
    },
  },
  handler: async c => {
    const user = requireNotificationUser(c);
    requirePush(c);
    const { endpoint, keys } = c.req.valid("json");
    if (!isAllowedPushEndpoint(endpoint)) {
      throw new HTTPException(400, {
        message: "The endpoint is not a known push service.",
      });
    }
    const validKeys =
      fromBase64Url(keys.auth).byteLength === 16 &&
      (await importPushReceiverKey(keys.p256dh).then(
        () => true,
        () => false,
      ));
    if (!validKeys) {
      throw new HTTPException(400, { message: "Invalid subscription keys." });
    }
    const device = await requireDevice(c);

    const saved = await savePushSubscription(c, {
      deviceId: device.id,
      endpoint,
      keys,
      userId: user.id,
    });

    return c.json(saved, 200);
  },
});

export const listPushSubscriptionsRoute = buildRoute({
  route: {
    method: "get",
    description:
      "The signed-in member's browsers with push, newest first. `current` marks this browser's device.",
    path: "/push/subscriptions",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ items: z.array(zodPushSubscriptionView) }),
          },
        },
        description: "Browsers with push",
      },
      ...unauthorizedResponse,
    },
  },
  handler: async c => {
    const user = requireNotificationUser(c);
    const device = await new DeviceModel(c).getExistingDeviceId();

    return c.json(
      {
        items: await listPushSubscriptions(c, {
          currentDeviceId: device?.id ?? null,
          userId: user.id,
        }),
      },
      200,
      PRIVATE,
    );
  },
});

export const deletePushSubscriptionRoute = buildRoute({
  route: {
    method: "delete",
    description: "Turn push off for one of the signed-in member's browsers.",
    path: "/push/subscriptions/{id}",
    request: { params: zodNotificationIdParams },
    responses: {
      200: {
        content: {
          "application/json": { schema: z.object({ success: z.boolean() }) },
        },
        description: "Subscription removed",
      },
      404: { description: "No such subscription for this member" },
      ...unauthorizedResponse,
    },
  },
  handler: async c => {
    const user = requireNotificationUser(c);
    const { id } = c.req.valid("param");
    const removed = await deletePushSubscriptions(c, {
      ids: [id],
      userId: user.id,
    });
    if (removed === 0) {
      throw new HTTPException(404, { message: "Subscription not found." });
    }

    return c.json({ success: true }, 200);
  },
});

export const sendTestPushRoute = buildRoute({
  route: {
    method: "post",
    description:
      'Send "Push works on this device" to the signed-in member\'s push subscription on the current device.',
    path: "/push/test",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ sent: z.number(), removed: z.number() }),
          },
        },
        description:
          "The push services' answers: `sent` accepted, `removed` expired subscriptions",
      },
      404: { description: "Push is not on in this browser" },
      ...pushOffResponse,
      ...unauthorizedResponse,
    },
  },
  handler: async c => {
    const user = requireNotificationUser(c);
    requirePush(c);
    const device = await requireDevice(c);
    const result = await sendTestPush(c, {
      deviceId: device.id,
      language: user.language,
      userId: user.id,
    });
    if (result.subscriptions === 0) {
      throw new HTTPException(404, {
        message: "Push is not on in this browser.",
      });
    }

    return c.json({ removed: result.removed, sent: result.sent }, 200);
  },
});
