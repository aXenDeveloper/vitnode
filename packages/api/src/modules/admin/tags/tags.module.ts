import { buildModule } from "@/builders";

import { archiveTagAdminRoute } from "./routes/archive.route";
import { createTagAdminRoute } from "./routes/create.route";
import { listTagsAdminRoute } from "./routes/list.route";
import {
  mergePreviewTagAdminRoute,
  mergeTagAdminRoute,
} from "./routes/merge.route";
import {
  approveTagAdminRoute,
  rejectTagAdminRoute,
} from "./routes/review.route";
import { updateTagAdminRoute } from "./routes/update.route";

/** AdminCP -> Content -> Tags: the curated topic tag vocabulary. */
export const tagsAdminModule = buildModule({
  name: "tags",
  routes: [
    listTagsAdminRoute,
    createTagAdminRoute,
    updateTagAdminRoute,
    archiveTagAdminRoute,
    mergePreviewTagAdminRoute,
    mergeTagAdminRoute,
    approveTagAdminRoute,
    rejectTagAdminRoute,
  ],
});
