import type { ApiPluginContract } from "@vitnode/api/lib/plugin";

import { buildApiPlugin } from "@vitnode/api/lib/plugin";

import { calendarModule, changeNotification, roleSettings } from "./events";
import messages from "./locales/api";
import { manifest } from "./manifest.gen";

/** Register public events, role settings and attendee notifications. */
export const calendarApiPlugin = () =>
  buildApiPlugin({
    manifest,
    messages,
    modules: [calendarModule],
    notificationTypes: [changeNotification],
    roleSettings,
  });

export type VitNodeApiPlugin = ApiPluginContract<
  ReturnType<typeof calendarApiPlugin>
>;
