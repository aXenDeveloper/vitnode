import { createContentModel } from "@vitnode/api/content/server";

import { dropUnofferedPrefixes, guardTopicPrefix } from "@/api/prefixes/guard";
import { topicContentType } from "@/content/topic";

export const topicContent = createContentModel(topicContentType, {
  beforeRefile: dropUnofferedPrefixes,
  guardWrite: guardTopicPrefix,
});

export const forum_topics = topicContent.table;
export const forum_topics_attributions =
  topicContent.provenanceTables.attributions;
export const forum_topics_file_bindings =
  topicContent.provenanceTables.fileBindings;
