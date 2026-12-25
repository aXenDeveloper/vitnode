import { buildModule } from "@/api/builders";

import { deleteFileRoute } from "./routes/delete.route";
import { readFileRoute } from "./routes/read.route";
import { uploadFileRoute } from "./routes/upload.route";

export const filesModule = buildModule({
  name: "files",
  routes: [uploadFileRoute, readFileRoute, deleteFileRoute],
});
