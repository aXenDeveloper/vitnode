import { buildModule } from "@/api/builders";

import { courseStateRoute } from "./routes/state.route";

export const courseModule = buildModule({
  name: "course",
  routes: [courseStateRoute],
});
