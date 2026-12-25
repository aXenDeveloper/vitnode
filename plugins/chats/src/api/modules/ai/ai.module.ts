import { buildModule } from "@/api/builders";

import {
  createSummaryRoute,
  deleteSummaryRoute,
  readSummaryRoute,
} from "./routes/summary.route";
import { translateRoute } from "./routes/translate.route";

/** Translation and summaries. Both read messages on the server; the browser only names them. */
export const aiModule = buildModule({
  name: "ai",
  routes: [
    translateRoute,
    createSummaryRoute,
    readSummaryRoute,
    deleteSummaryRoute,
  ],
});
