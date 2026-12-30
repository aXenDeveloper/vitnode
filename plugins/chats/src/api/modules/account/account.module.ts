import { buildModule } from "@/api/builders";

import { profileRoute, updatePreferencesRoute } from "./routes/profile.route";
import { audienceRolesRoute } from "./routes/roles.route";

export const accountModule = buildModule({
  name: "account",
  routes: [profileRoute, updatePreferencesRoute, audienceRolesRoute],
});
