import { buildModule } from "@/builders";

import { pickerTagsRoute } from "./routes/picker.route";
import { suggestTagRoute } from "./routes/suggest.route";
import { mergeContentTagTask, reindexContentTagTask } from "./tasks/tags.tasks";

/**
 * Topic tags for members: the author picker and tag suggestions. Vocabulary
 * management is the `admin/tags` module; filtering and discovery live in
 * `search`.
 */
export const tagsModule = buildModule({
  name: "tags",
  routes: [pickerTagsRoute, suggestTagRoute],
  queueTasks: [reindexContentTagTask, mergeContentTagTask],
});
