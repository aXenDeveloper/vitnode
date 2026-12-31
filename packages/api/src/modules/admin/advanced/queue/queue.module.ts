import { buildModule } from "@/builders";

import { cleanQueueTasksRoute } from "./routes/clean.route";
import { getQueueTasksRoute } from "./routes/list.route";
import { manageQueueTaskRoute } from "./routes/manage.route";

export const queueAdminModule = buildModule({
  name: "queue",
  routes: [getQueueTasksRoute, cleanQueueTasksRoute, manageQueueTaskRoute],
});
