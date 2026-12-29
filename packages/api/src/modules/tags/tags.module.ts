import { buildModule } from "@/builders";

import { tagLimitRoute } from "./routes/limit.route";
import { pickerTagsRoute } from "./routes/picker.route";
import { suggestTagRoute } from "./routes/suggest.route";
import { mergeContentTagTask, reindexContentTagTask } from "./tasks/tags.tasks";

/**
 * Topic tags for members: the author picker, the limit and tag suggestions. Vocabulary
 * management is the `admin/tags` module; filtering and discovery live in
 * `search`.
 */
export const tagsModule = buildModule({
  name: "tags",
  routes: [pickerTagsRoute, tagLimitRoute, suggestTagRoute],
  queueTasks: [reindexContentTagTask, mergeContentTagTask],
});
