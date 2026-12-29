import { buildModule } from "@/builders";

import { ssoConnectionsModule } from "./connections/connections.module";
import { assertionCallbackRoute, callbackRoute } from "./routes/callback.route";
import { createUrlRoute } from "./routes/create-url.route";
import { linkRoute } from "./routes/link.route";
import { ssoPendingConfirmRoute } from "./routes/pending-confirm.route";
import { ssoPendingEmailRoute } from "./routes/pending-email.route";

export const ssoUserModule = buildModule({
  name: "sso",
  routes: [
    callbackRoute,
    assertionCallbackRoute,
    createUrlRoute,
    linkRoute,
    ssoPendingEmailRoute,
    ssoPendingConfirmRoute,
  ],
  modules: [ssoConnectionsModule],
});
