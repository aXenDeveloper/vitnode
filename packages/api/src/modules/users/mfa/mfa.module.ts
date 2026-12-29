import { buildModule } from "@/builders";

import {
  mfaTotpChangeConfirmRoute,
  mfaTotpChangeRoute,
} from "./routes/change.route";
import { buildIdentityConfirmationRoutes } from "./routes/confirm-identity.route";
import { mfaTotpDisableRoute } from "./routes/disable.route";
import { buildTotpEnableRoute } from "./routes/enable.route";
import { mfaRecoveryCodesRoute } from "./routes/recovery-codes.route";
import { buildTotpSetupRoute } from "./routes/setup.route";
import { mfaStatusRoute } from "./routes/status.route";

export const mfaUserModule = buildModule({
  name: "mfa",
  routes: [
    mfaStatusRoute,
    buildTotpSetupRoute({ admin: false }),
    buildTotpEnableRoute({ admin: false }),
    mfaTotpDisableRoute,
    mfaRecoveryCodesRoute,
    mfaTotpChangeRoute,
    mfaTotpChangeConfirmRoute,
    ...buildIdentityConfirmationRoutes({ admin: false }),
  ],
});
