import { buildModule } from "@/builders";
import { mediaRetention } from "@/modules/media/change";
import { mediaMultipartRoutes } from "@/modules/media/multipart";
import { mediaRoutes } from "@/modules/media/routes";
import {
  mediaSearchTerms,
  mediaSuggestions,
} from "@/modules/media/suggestions";

import { deleteUserFileRoute } from "./routes/delete.route";
import { downloadUserFileRoute } from "./routes/download.route";
import { uploadEditorFileRoute } from "./routes/editor-upload.route";
import { listUserFilesRoute } from "./routes/list.route";

export const userFilesModule = buildModule({
  name: "files",
  cronJobs: [mediaRetention],
  routes: [
    mediaSearchTerms(false),
    mediaSuggestions(false),
    ...mediaRoutes(false),
    ...mediaMultipartRoutes(false),
    listUserFilesRoute,
    downloadUserFileRoute,
    deleteUserFileRoute,
    uploadEditorFileRoute,
  ],
});
