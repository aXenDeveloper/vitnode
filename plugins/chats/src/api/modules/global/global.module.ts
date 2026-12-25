import { buildModule } from "@/api/builders";

import { globalParticipantsRoute } from "./routes/participants.route";
import { showGlobalRoute } from "./routes/show.route";
import {
  createSilenceRoute,
  deleteSilenceRoute,
} from "./routes/silences.route";

export const globalModule = buildModule({
  name: "global",
  routes: [
    showGlobalRoute,
    globalParticipantsRoute,
    createSilenceRoute,
    deleteSilenceRoute,
  ],
});
