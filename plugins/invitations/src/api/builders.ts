import { bindApiPlugin } from "@vitnode/api/lib/bind-api-plugin";

import { manifest } from "@/manifest.gen";

/** Server-side route, module and event builders for invitations. */
export const { buildModule, buildRoute, defineEvent } = bindApiPlugin(manifest);
