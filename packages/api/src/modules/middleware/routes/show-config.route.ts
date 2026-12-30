import { buildRoute } from "@/builders";
import { json } from "@/modules/openapi";

import { routeMiddlewareSchema } from "../middleware.schema";

export const routeMiddleware = buildRoute({
  allowWhenOffline: true,
  route: {
    path: "/",
    method: "get",
    description: "Middleware route with user authentication",
    responses: {
      200: json(routeMiddlewareSchema, "Middleware route"),
    },
  },
  handler: c => {
    const { authorization, captcha, email, integrations } = c.get("core");

    return c.json(
      {
        ai: { models: c.get("ai").models() },
        integrations: integrations?.length ? true : undefined,
        isEmail: !!email?.adapter,
        passkeys: authorization.passkeys.enabled,
        password: authorization.password.enabled,
        sso: authorization.ssoAdapters.map(s => ({
          id: s.id,
          name: s.name,
          icon: s.icon,
          brandColor: s.brandColor,
        })),
        captcha: captcha
          ? { siteKey: captcha.siteKey ?? "", type: captcha.type }
          : undefined,
      },
      200,
    );
  },
});
