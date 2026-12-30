import { bindApiPlugin } from "@vitnode/api/lib/bind-api-plugin";

import { manifest } from "@/manifest.gen";

const builders = bindApiPlugin(manifest);

/** The API builders, bound to this plugin's id. */
export const buildModule = builders.buildModule;
export const buildRoute = builders.buildRoute;
export const buildQueueTask = builders.buildQueueTask;
export const defineEvent = builders.defineEvent;
