import { bindApiPlugin } from "@vitnode/api/lib/bind-api-plugin";
import { z } from "zod";

import { settingsSchema } from "@/contract";
import { manifest } from "@/manifest.gen";

const api = bindApiPlugin(manifest);
export const buildModule = api.buildModule;
export const buildRoute = api.buildRoute;
export const earnedEvent = api.defineEvent({
  name: "achievements.earned",
  payload: z.object({ id: z.string(), userId: z.number().int().positive() }),
});
export const settingsChangedEvent = api.defineEvent({
  name: "achievements.settings_changed",
  payload: settingsSchema,
});
