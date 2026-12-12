import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import {
  NEWSLETTER_RESUBSCRIBE_PURPOSE,
  NEWSLETTER_UNSUBSCRIBE_PURPOSE,
  setNewsletterSubscription,
  signNewsletterUndoToken,
  verifyNewsletterToken,
} from "@/lib/bulk-mail/newsletter";

const tokenSchema = z.string().min(1).max(512);

const errorResponse = {
  content: {
    "application/json": { schema: z.object({ error: z.string() }) },
  },
  description: "The link is invalid or has expired",
};

export const newsletterUnsubscribeRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "post",
    path: "/newsletter/unsubscribe",
    description:
      "One-click newsletter unsubscribe (RFC 8058) for the link in every newsletter. Needs no session, no captcha and no body - mail providers call it from their own unsubscribe button. Returns a token for the Undo button, valid for 7 days",
    request: { query: z.object({ token: tokenSchema }) },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ undoToken: z.string() }),
          },
        },
        description: "Unsubscribed (or already unsubscribed)",
      },
      400: errorResponse,
    },
  },
  handler: async c => {
    const { token } = c.req.valid("query");
    const userId = await verifyNewsletterToken(
      c,
      token,
      NEWSLETTER_UNSUBSCRIBE_PURPOSE,
    );
    if (
      userId === null ||
      !(await setNewsletterSubscription(c, userId, false))
    ) {
      return c.json({ error: "invalid_token" }, 400);
    }

    return c.json({ undoToken: await signNewsletterUndoToken(c, userId) }, 200);
  },
});

export const newsletterResubscribeRoute = buildRoute({
  allowWhenOffline: true,
  route: {
    method: "post",
    path: "/newsletter/resubscribe",
    description:
      "Undo an unsubscribe with the `undoToken` it returned, within 7 days. Needs no session. Records a new newsletter consent",
    request: {
      body: {
        required: true,
        content: {
          "application/json": { schema: z.object({ token: tokenSchema }) },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ newsletter: z.literal(true) }),
          },
        },
        description: "Subscribed again",
      },
      400: errorResponse,
    },
  },
  handler: async c => {
    const { token } = c.req.valid("json");
    const userId = await verifyNewsletterToken(
      c,
      token,
      NEWSLETTER_RESUBSCRIBE_PURPOSE,
    );
    if (
      userId === null ||
      !(await setNewsletterSubscription(c, userId, true))
    ) {
      return c.json({ error: "invalid_token" }, 400);
    }

    return c.json({ newsletter: true as const }, 200);
  },
});

export const updateMyNewsletterRoute = buildRoute({
  route: {
    method: "put",
    path: "/me/newsletter",
    description:
      "Turn the signed-in member's newsletter on or off. Turning it on records the consent time. Account notices are sent either way",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({ newsletter: z.boolean() }),
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ newsletter: z.boolean() }),
          },
        },
        description: "Saved",
      },
      401: { description: "Unauthorized" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401, { message: "Unauthorized" });

    const { newsletter } = c.req.valid("json");
    await setNewsletterSubscription(c, user.id, newsletter);

    return c.json({ newsletter }, 200);
  },
});
