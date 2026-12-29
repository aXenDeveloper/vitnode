import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { z } from "@hono/zod-openapi";
import { bindApiPlugin } from "@vitnode/api/lib/bind-api-plugin";
import { buildCron } from "@vitnode/api/lib/cron";
import { buildApiPlugin } from "@vitnode/api/lib/plugin";

import { check } from "./api/leave";
import { hrNotice } from "./api/notifications";
import { operate, changed } from "./api/operation";
import messages from "./locales/api";
import { manifest } from "./manifest.gen";
import { request, selection, type View } from "./model";
import { permissions } from "./staff-permissions";
const { buildRoute, buildModule } = bindApiPlugin(manifest);
const routes = (admin: boolean) => {
  const guard = admin
    ? { adminStaffPermission: permissions.admin.workforce.canManage }
    : {};
  const access = admin ? "admin" : "member";
  const responses = {
    200: {
      description: "Restricted HR view",
      content: {
        "application/json": {
          schema: z.custom<View>().openapi({ type: "object" }),
        },
      },
    },
    403: { description: "No access" },
    409: { description: "Workforce constraint or outdated revision" },
  };
  const headers = { "Cache-Control": "private, no-store" };
  return [
    buildRoute({
      ...guard,
      route: {
        method: "post",
        path: "/view",
        request: {
          body: {
            required: true,
            content: { "application/json": { schema: selection } },
          },
        },
        responses,
      },
      handler: async c => {
        const view = await operate(c, c.req.valid("json"), access);
        check(view);
        return c.json(view, 200, headers);
      },
    }),
    buildRoute({
      ...guard,
      route: {
        method: "post",
        path: "/change",
        request: {
          body: {
            required: true,
            content: { "application/json": { schema: request } },
          },
        },
        responses,
      },
      handler: async c => {
        const view = await operate(c, c.req.valid("json"), access);
        check(view);
        return c.json(view, 200, headers);
      },
    }),
  ] as const;
};
const job = buildCron({
  name: "hr-reminders",
  description: "Close benefit cycles and remind staff about deadlines",
  schedule: "5 * * * *",
  handler: async c => {
    await operate(c, { team: false, month: "2000-01" }, "cron");
  },
});
/** Register next to hrPlugin(). Installs scoped employee and AdminCP operations. */
export const hrApiPlugin = () =>
  buildApiPlugin({
    manifest,
    messages,
    permissionStaff: permissions,
    eventDefinitions: [changed],
    notificationTypes: [hrNotice],
    modules: [
      buildModule({
        name: "workforce",
        routes: [...routes(false)],
        cronJobs: [job],
      }),
      buildModule({ name: "admin", routes: [...routes(true)] }),
    ],
  });
export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof hrApiPlugin>
>;
