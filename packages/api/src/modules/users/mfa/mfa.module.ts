import { buildModule } from "@/builders";

import { mfaTotpDisableRoute } from "./routes/disable.route";
import { mfaTotpEnableRoute } from "./routes/enable.route";
import { mfaRecoveryCodesRoute } from "./routes/recovery-codes.route";
import { mfaTotpSetupRoute } from "./routes/setup.route";
import { mfaStatusRoute } from "./routes/status.route";

export const mfaUserModule = buildModule({
  name: "mfa",
  routes: [
    mfaStatusRoute,
    mfaTotpSetupRoute,
    mfaTotpEnableRoute,
    mfaTotpDisableRoute,
    mfaRecoveryCodesRoute,
  ],
});
