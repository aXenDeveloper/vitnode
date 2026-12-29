import { buildModule } from "@/builders";

import { searchDriftCron } from "./cron/search-drift.cron";
import { authorsRoute } from "./routes/authors.route";
import { facetsRoute } from "./routes/facets.route";
import { popularRoute } from "./routes/popular.route";
import { popularityRoute } from "./routes/popularity.route";
import { searchRoute } from "./routes/search.route";
import { suggestRoute } from "./routes/suggest.route";
import { tagsRoute } from "./routes/tags.route";
import { timelineRoute } from "./routes/timeline.route";
import { rebuildSearchIndexTask } from "./tasks/rebuild-index.task";

export const searchModule = buildModule({
  name: "search",
  routes: [
    searchRoute,
    timelineRoute,
    authorsRoute,
    facetsRoute,
    suggestRoute,
    tagsRoute,
    popularRoute,
    popularityRoute,
  ],
  queueTasks: [rebuildSearchIndexTask],
  cronJobs: [searchDriftCron],
});
