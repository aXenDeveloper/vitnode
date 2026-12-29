import { z } from "@hono/zod-openapi";

import { buildModule, buildRoute } from "@/builders";
import { integrationCleanupCron } from "@/integrations/cleanup";
import { consentService } from "@/integrations/consent";
import { json, jsonBody } from "@/modules/openapi";

const provider = z.string().regex(/^[\w-]{1,128}$/);
const list = z.object({
  items: z.array(
    z.object({
      plugin: z.string(),
      provider,
      permission: z.string(),
      active: z.boolean(),
      consented: z.boolean(),
      configured: z.boolean(),
    }),
  ),
});
const success = json(
  z.object({ success: z.boolean() }),
  "Whether the operation succeeded",
);
const errors = {
  400: { description: "Invalid request or expired callback" },
  401: { description: "Sign in required" },
  403: { description: "Provider or permission not available" },
  502: { description: "Provider unavailable" },
};

const list200 = json(list, "What plugins need and what the member granted");
const url200 = json(
  z.object({ url: z.string().nullable() }),
  "Provider URL, or null when already granted",
);
const callbackBody = z.strictObject({
  provider,
  state: z.string().regex(/^iu_[a-f0-9]{64}$/),
  code: z.string().min(1).max(4096).optional(),
});
const providerBody = z.strictObject({ provider });

const routes = [
  buildRoute({
    route: {
      method: "get",
      path: "/list",
      description:
        "List what plugins may do with the signed-in member's accounts.",
      responses: { 200: list200, ...errors },
    },
    handler: async c =>
      c.json(await consentService(c).list(), 200, {
        "Cache-Control": "private, no-store",
      }),
  }),
  buildRoute({
    confirmIdentity: true,
    route: {
      method: "post",
      path: "/authorize",
      description:
        "Grant everything plugins need from the member's account at this provider, requesting any missing access.",
      request: { body: jsonBody(providerBody) },
      responses: { 200: url200, ...errors },
    },
    handler: async c =>
      c.json(
        await consentService(c).update(c.req.valid("json").provider),
        200,
        { "Cache-Control": "no-store" },
      ),
  }),
  buildRoute({
    route: {
      method: "post",
      path: "/callback",
      description: "Finish or cancel a single-use permission update.",
      request: { body: jsonBody(callbackBody) },
      responses: { 200: success, ...errors },
    },
    handler: async c =>
      c.json(await consentService(c).callback(c.req.valid("json")), 200),
  }),
  buildRoute({
    confirmIdentity: true,
    route: {
      method: "post",
      path: "/revoke",
      description:
        "Remove every plugin permission at this provider without unlinking sign-in.",
      request: { body: jsonBody(providerBody) },
      responses: { 200: success, ...errors },
    },
    handler: async c =>
      c.json(await consentService(c).remove(c.req.valid("json").provider), 200),
  }),
] as const;

export const integrationsModule = buildModule({
  name: "integrations",
  routes: [...routes],
  cronJobs: [integrationCleanupCron],
});
