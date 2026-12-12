import { buildModule } from "@/builders";

import { checkBanAdminRoute } from "./routes/check.route";
import { createBanAdminRoute } from "./routes/create.route";
import { deleteBanAdminRoute } from "./routes/delete.route";
import { listBansAdminRoute } from "./routes/list.route";

export const bansAdminModule = buildModule({
  name: "bans",
  routes: [
    listBansAdminRoute,
    createBanAdminRoute,
    checkBanAdminRoute,
    deleteBanAdminRoute,
  ],
});
