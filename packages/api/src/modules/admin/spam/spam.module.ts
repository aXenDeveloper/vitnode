import { buildModule } from "@/builders";

import { showSpamAdminRoute } from "./routes/show.route";
import { updateSpamAdminRoute } from "./routes/update.route";

export const spamAdminModule = buildModule({
  name: "spam",
  routes: [showSpamAdminRoute, updateSpamAdminRoute],
});
