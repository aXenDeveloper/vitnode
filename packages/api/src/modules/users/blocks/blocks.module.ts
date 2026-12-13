import { buildModule } from "@/builders";

import { userBlockIdsRoute } from "./routes/ids.route";
import { listUserBlocksRoute } from "./routes/list.route";
import { removeUserBlockRoute } from "./routes/remove.route";
import { setUserBlockRoute } from "./routes/set.route";
import { userBlockStatusRoute } from "./routes/status.route";

/** The signed-in member's ignored and blocked members: `/users/blocks`. */
export const userBlocksModule = buildModule({
  name: "blocks",
  routes: [
    listUserBlocksRoute,
    userBlockIdsRoute,
    userBlockStatusRoute,
    setUserBlockRoute,
    removeUserBlockRoute,
  ],
});
