import { z } from "@hono/zod-openapi";

import { buildModule, buildRoute } from "./builders";
import { localPayments } from "./local-provider";

const params = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/) });

const page = (title: string, body: string) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body><main><h1>${title}</h1>${body}</main></body>
</html>`;

/** The hosted page: what a customer sees at the provider. */
const showRoute = buildRoute({
  route: {
    method: "get",
    path: "/{id}",
    description: "The provider's checkout page",
    request: { params },
    responses: { 200: { description: "The page" } },
  },
  handler: c => {
    const { id } = c.req.valid("param");
    const checkout = localPayments.find(id);
    if (checkout.status !== "pending") {
      return c.html(page("This checkout is closed", ""));
    }

    return c.html(
      page(
        "Local payments",
        `<p>${checkout.description}: ${String(checkout.amount)} ${String(checkout.currency)}</p>
<form action="${checkout.url}/pay" method="post"><button>Pay</button></form>
<a href="${checkout.cancelUrl}">Cancel</a>`,
      ),
    );
  },
});

const payRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/pay",
    description: "The customer pays",
    request: { params },
    responses: { 303: { description: "Back to the shop" } },
  },
  handler: c => {
    const { id } = c.req.valid("param");

    return c.redirect(localPayments.close(id, "succeeded").successUrl, 303);
  },
});

const expireRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/expire",
    description: "The provider closes a checkout nobody paid",
    request: { params },
    responses: { 204: { description: "Closed" } },
  },
  handler: c => {
    const { id } = c.req.valid("param");
    localPayments.close(id, "expired");

    return c.body(null, 204);
  },
});

const webhookRoute = buildRoute({
  route: {
    method: "get",
    path: "/{id}/webhook",
    description: "The signed webhook a journey delivers",
    request: { params },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              body: z.string(),
              headers: z.record(z.string(), z.string()),
            }),
          },
        },
        description: "The webhook",
      },
    },
  },
  handler: c => c.json(localPayments.webhookOf(c.req.valid("param").id), 200),
});

export const checkoutsModule = buildModule({
  name: "checkouts",
  routes: [showRoute, payRoute, expireRoute, webhookRoute],
});
