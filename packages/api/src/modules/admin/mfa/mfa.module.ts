import { buildModule } from "@/builders";
import { buildIdentityConfirmationRoutes } from "@/modules/users/mfa/routes/confirm-identity.route";
import { buildTotpEnableRoute } from "@/modules/users/mfa/routes/enable.route";
import { buildTotpSetupRoute } from "@/modules/users/mfa/routes/setup.route";

import { ownMfaStatusAdminRoute } from "./routes/status.route";

/**
 * The signed-in admin's own two-factor sign-in, on their AdminCP session: set
 * it up when the site requires it, and confirm sensitive actions. It is part
 * of getting into the AdminCP, so no staff permission guards it.
 */
export const mfaAdminModule = buildModule({
  name: "mfa",
  routes: [
    ownMfaStatusAdminRoute,
    buildTotpSetupRoute({ admin: true }),
    buildTotpEnableRoute({ admin: true }),
    ...buildIdentityConfirmationRoutes({ admin: true }),
  ],
});
