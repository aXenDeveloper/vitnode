import { buildModule } from "@/builders";
import { mediaMultipartRoutes } from "@/modules/media/multipart";
import { mediaRoutes } from "@/modules/media/routes";
import {
  mediaSearchTerms,
  mediaSuggestions,
} from "@/modules/media/suggestions";

import { deleteFileAltAdminRoute } from "./routes/delete-alt.route";
import { deleteFileAdminRoute } from "./routes/delete.route";
import { downloadFileAdminRoute } from "./routes/download.route";
import { uploadEditorFileAdminRoute } from "./routes/editor-upload.route";
import { listFilesAdminRoute } from "./routes/list.route";
import { mediaStatsRoute } from "./routes/media-stats.route";
import { getFileAltAdminRoute } from "./routes/show-alt.route";
import { updateFileAltPolicyAdminRoute } from "./routes/update-alt-policy.route";
import { updateFileAltAdminRoute } from "./routes/update-alt.route";

export const filesAdminModule = buildModule({
  name: "files",
  routes: [
    mediaStatsRoute,
    mediaSearchTerms(true),
    mediaSuggestions(true),
    ...mediaRoutes(true),
    ...mediaMultipartRoutes(true),
    listFilesAdminRoute,
    downloadFileAdminRoute,
    deleteFileAdminRoute,
    getFileAltAdminRoute,
    updateFileAltAdminRoute,
    deleteFileAltAdminRoute,
    updateFileAltPolicyAdminRoute,
    uploadEditorFileAdminRoute,
  ],
});
