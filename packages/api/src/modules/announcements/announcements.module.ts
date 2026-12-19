import { buildModule } from "@/builders";

import { activeAnnouncementsRoute } from "./routes/active.route";
import { dismissAnnouncementRoute } from "./routes/dismiss.route";

/** Public delivery of moderator announcements; managing them lives in the moderation module. */
export const announcementsModule = buildModule({
  name: "announcements",
  routes: [activeAnnouncementsRoute, dismissAnnouncementRoute],
});
