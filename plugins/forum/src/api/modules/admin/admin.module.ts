import { buildContentAdminModule, buildModule } from "@/api/builders";
import { forumContainers } from "@/content/forums";
import { commentContent } from "@/database/comments";
import { topicContent } from "@/database/topics";

import { prefixesAdminModule } from "./prefixes/prefixes.module";

export const adminModule = buildModule({
  name: "admin",
  routes: [],
  modules: [
    prefixesAdminModule,
    buildContentAdminModule({
      containers: [forumContainers],
      contentTypes: [topicContent, commentContent],
    }),
  ],
});
