import { createContentFeedback } from "@vitnode/api/content/server/feedback";

import { forum_topics } from "./topics";

export const topicFeedback = createContentFeedback(
  "forum_topic",
  () => forum_topics.id,
);
export const forum_topic_feedback = topicFeedback.table;
