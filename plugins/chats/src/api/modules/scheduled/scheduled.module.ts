import { buildModule } from "@/api/builders";

import { createScheduledRoute } from "./routes/create.route";
import { deleteScheduledRoute } from "./routes/delete.route";
import { listScheduledRoute } from "./routes/list.route";
import { updateScheduledRoute } from "./routes/update.route";

export const scheduledModule = buildModule({
  name: "scheduled",
  routes: [
    listScheduledRoute,
    createScheduledRoute,
    updateScheduledRoute,
    deleteScheduledRoute,
  ],
});
