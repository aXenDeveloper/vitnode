import { z } from "zod";

import { buildRoute } from "@/builders";
import { SSOModel } from "@/models/sso";
import { json } from "@/modules/openapi";

export const createUrlRoute = buildRoute({
  termsAcceptance: "exempt",
  allowWhenOffline: true,
  route: {
    method: "post",
    description: "Generate SSO URL",
    path: "/{providerId}",
    request: {
      params: z.object({
        providerId: z.string(),
      }),
    },
    responses: {
      200: json(z.object({ url: z.string() }), "URL"),
    },
  },
  handler: async c => {
    const { providerId } = c.req.valid("param");
    const url = await new SSOModel(c).getUrl(providerId);

    return c.json({
      url,
    });
  },
});
