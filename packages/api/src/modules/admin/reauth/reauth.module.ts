import { buildModule } from "@/builders";

import { reauthPasskeyOptionsAdminRoute } from "./routes/passkey-options.route";
import { reauthPasskeyVerifyAdminRoute } from "./routes/passkey-verify.route";
import { reauthPasswordAdminRoute } from "./routes/password.route";

/**
 * `/admin/reauth/*`: an administrator confirms their own identity on the
 * current AdminCP session. Session-only - no staff permission - so a
 * restricted administrator can confirm before a change they are allowed to
 * make.
 */
export const reauthAdminModule = buildModule({
  name: "reauth",
  routes: [
    reauthPasswordAdminRoute,
    reauthPasskeyOptionsAdminRoute,
    reauthPasskeyVerifyAdminRoute,
  ],
});
