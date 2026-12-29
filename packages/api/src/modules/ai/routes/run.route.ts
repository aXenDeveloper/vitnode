import { buildRoute } from "@/builders";
import {
  zodAiErrorBody,
  zodAiRunBody,
  zodAiRunResponse,
} from "@/lib/ai/run.schema";
import { json, jsonBody } from "@/modules/openapi";

export const runAiRoute = buildRoute({
  route: {
    method: "post",
    description: "Run a registered AI action for the signed-in user.",
    path: "/run",
    request: {
      body: jsonBody(zodAiRunBody),
    },
    responses: {
      200: json(
        zodAiRunResponse,
        "The action's validated output and safe usage metadata",
      ),
      403: json(zodAiErrorBody, "No access to the action or the content"),
      429: json(zodAiErrorBody, "A personal limit was reached"),
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    const result = await c.get("ai").run({
      ...body,
      resource: body.resource ?? undefined,
      signal: c.req.raw.signal,
    });

    return c.json(result, 200);
  },
});
