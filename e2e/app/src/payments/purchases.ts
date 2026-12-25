import { z } from "@hono/zod-openapi";
import { PaymentError } from "@vitnode/api/lib/payments/errors";
import { HTTPException } from "hono/http-exception";

import { buildModule, buildRoute } from "./builders";
import { localPayments } from "./local-provider";

/** The price is the server's alone: the browser names an item. */
const ITEMS = {
  poster: { amount: 1200, title: "Poster" },
  "sticker-pack": { amount: 500, title: "Sticker pack" },
} as const;
const CURRENCY = "usd";

const zodItem = z.enum(["poster", "sticker-pack"]);
type Item = z.infer<typeof zodItem>;

const referenceOf = (userId: number, item: Item) => `${item}:${String(userId)}`;

const listRoute = buildRoute({
  route: {
    method: "get",
    path: "/",
    description: "The items and what the member's payments say about them",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.array(
              z.object({
                attempts: z.array(z.string()),
                item: zodItem,
                paid: z.boolean(),
                title: z.string(),
              }),
            ),
          },
        },
        description: "The items",
      },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const items = await Promise.all(
      zodItem.options.map(async item => {
        const payments = await c
          .get("payments")
          .listByReference(referenceOf(user.id, item));
        const attempts = payments.map(({ status }) => status);

        return {
          attempts,
          item,
          paid: attempts.includes("succeeded"),
          title: ITEMS[item].title,
        };
      }),
    );

    return c.json(items, 200);
  },
});

const buyRoute = buildRoute({
  route: {
    method: "post",
    path: "/checkout",
    description: "Starts or resumes the checkout of an item",
    request: {
      body: {
        content: {
          "application/json": { schema: z.object({ item: zodItem }) },
        },
        required: true,
      },
    },
    responses: {
      200: {
        content: {
          "application/json": { schema: z.object({ redirectUrl: z.string() }) },
        },
        description: "Where to pay",
      },
      401: { description: "Not signed in" },
      409: { description: "Already paid, or being paid" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const { item } = c.req.valid("json");
    const payments = c.get("payments");
    const reference = referenceOf(user.id, item);
    const attempts = await payments.listByReference(reference);
    if (attempts.some(({ status }) => status === "succeeded")) {
      throw new HTTPException(409);
    }

    try {
      const { redirectUrl } = await payments.createCheckout({
        amount: ITEMS[item].amount,
        cancelPath: "/shop",
        currency: CURRENCY,
        description: ITEMS[item].title,
        providerId: localPayments.provider.id,
        reference,
        successPath: "/shop",
        userId: user.id,
      });

      return c.json({ redirectUrl }, 200);
    } catch (error) {
      if (error instanceof PaymentError) throw new HTTPException(409);
      throw error;
    }
  },
});

export const purchasesModule = buildModule({
  name: "purchases",
  routes: [listRoute, buyRoute],
});
