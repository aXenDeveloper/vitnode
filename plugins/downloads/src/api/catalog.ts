import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { CommerceOffers, Ctx } from "./common";

import { activationInput, id, resourceView } from "../schemas";
import { buildRoute } from "./builders";
import { body, ok, written } from "./common";
import { activate, claim, deactivate, download } from "./members";
import { readResources } from "./read";

const viewer = { signedIn: z.boolean(), commerce: z.boolean() };
const listing = ok(z.object({ ...viewer, items: z.array(resourceView) }));
const params = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d{0,9}$/)
    .refine(value => id.safeParse(Number(value)).success),
});

const list = async (
  c: Ctx,
  view: "catalog" | "library",
  offers?: CommerceOffers,
) => {
  const { items, signedIn, commerce } = await readResources(c, view, offers);
  return { items, signedIn, commerce };
};

export const catalogRoutes = (offers?: CommerceOffers) =>
  [
    buildRoute({
      route: { method: "get", path: "/", responses: listing },
      handler: async c => c.json(await list(c, "catalog", offers), 200),
    }),
    buildRoute({
      route: { method: "get", path: "/library", responses: listing },
      handler: async c => c.json(await list(c, "library", offers), 200),
    }),
    buildRoute({
      route: {
        method: "get",
        path: "/{id}",
        request: { params },
        responses: ok(z.object({ ...viewer, item: resourceView })),
      },
      handler: async c => {
        const { items, signedIn, commerce } = await readResources(
          c,
          "catalog",
          offers,
          Number(c.req.valid("param").id),
        );
        const [item] = items;
        if (!item) throw new HTTPException(404);
        return c.json({ item, signedIn, commerce }, 200);
      },
    }),
    buildRoute({
      termsAcceptance: "enforce",
      route: {
        method: "get",
        path: "/{id}/download",
        request: { params },
        responses: {
          200: {
            content: {
              "application/octet-stream": {
                schema: z
                  .string()
                  .openapi({ type: "string", format: "binary" }),
              },
            },
            description: "Private release file",
          },
        },
      },
      handler: async c => download(c, Number(c.req.valid("param").id)),
    }),
    buildRoute({
      route: {
        method: "post",
        path: "/claim",
        request: { body: body(z.object({ editionId: id })) },
        responses: written,
      },
      handler: async c =>
        c.json(await claim(c, c.req.valid("json").editionId), 200),
    }),
    buildRoute({
      route: {
        method: "post",
        path: "/activate",
        request: { body: body(activationInput) },
        responses: written,
      },
      handler: async c => {
        const { grantId, label } = c.req.valid("json");
        return c.json(await activate(c, grantId, label), 200);
      },
    }),
    buildRoute({
      route: {
        method: "post",
        path: "/deactivate",
        request: { body: body(z.object({ activationId: id })) },
        responses: written,
      },
      handler: async c =>
        c.json(await deactivate(c, c.req.valid("json").activationId), 200),
    }),
  ] as const;
