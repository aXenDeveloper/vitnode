import { createContentModel } from "@vitnode/api/content/server";

import { topicContentType } from "@/content/topic";

export const topicContent = createContentModel(topicContentType);

export const forum_topics = topicContent.table;
export const forum_topics_attributions =
  topicContent.provenanceTables.attributions;
export const forum_topics_file_bindings =
  topicContent.provenanceTables.fileBindings;
