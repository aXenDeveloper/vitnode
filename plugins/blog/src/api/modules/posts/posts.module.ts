import { buildModule } from "@/api/builders";

import {
  articleReadingRoute,
  updateArticleReadingRoute,
} from "./routes/reading.route";
import { postSlugRoute } from "./routes/show-slug.route";

export const postsModule = buildModule({
  name: "posts",
  routes: [postSlugRoute, articleReadingRoute, updateArticleReadingRoute],
});
