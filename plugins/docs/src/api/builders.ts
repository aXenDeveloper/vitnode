import { bindApiPlugin } from "@vitnode/api/lib/bind-api-plugin";

import { manifest } from "@/manifest.gen";

export const { buildRoute, buildModule } = bindApiPlugin(manifest);
