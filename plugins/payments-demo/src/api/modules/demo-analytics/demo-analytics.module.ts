import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import { buildModule, buildRoute } from "@/api/builders";
import { demoServerAnalyticsEvents } from "@/privacy/server";

const eventsRoute = buildRoute({
  route: {
    method: "get",
    path: "/events",
    description:
      "Development only: what the demo analytics integration received on the server, newest last. `404` in production.",
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              events: z.array(
                z.object({
                  at: z.string(),
                  name: z.string(),
                  payload: z.record(z.string(), z.unknown()),
                }),
              ),
            }),
          },
        },
        description: "The demo sink's events",
      },
    },
  },
  handler: c => {
    if (process.env.NODE_ENV === "production") throw new HTTPException(404);
    c.header("cache-control", "no-store");

    return c.json({ events: [...demoServerAnalyticsEvents()] }, 200);
  },
});

/** The demo analytics sink, readable while developing. */
export const demoAnalyticsModule = buildModule({
  name: "demo-analytics",
  routes: [eventsRoute],
});
