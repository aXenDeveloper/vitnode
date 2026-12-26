import { buildModule } from "@/api/builders";
import { discoveryRoute } from "@/api/discovery";
import { adminMediaModule } from "@/api/media";

import { adminStateRoute } from "./routes/state.route";

export const adminModule = buildModule({
  name: "admin",
  routes: [adminStateRoute, discoveryRoute],
  modules: [adminMediaModule],
});
