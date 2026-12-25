import { buildModule } from "@/api/builders";

import { adminStateRoute } from "./routes/state.route";

export const adminModule = buildModule({
  name: "admin",
  routes: [adminStateRoute],
});
