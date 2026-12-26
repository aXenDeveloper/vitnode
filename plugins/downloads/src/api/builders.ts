import { bindApiPlugin } from "@vitnode/api/lib/bind-api-plugin";

import { manifest } from "../manifest.gen";

const builders = bindApiPlugin(manifest);
export const buildModule = builders.buildModule;
export const buildRoute = builders.buildRoute;
export const defineEvent = builders.defineEvent;
