import { buildModule } from "@/api/builders";
import {
  forumFeedLiveEventListeners,
  forumStatsEventListeners,
} from "@/api/lib/events";

import { feedLiveRoute } from "./routes/feed-live.route";
import { forumFeedRoute } from "./routes/list-feed.route";
import { forumStatsRoute } from "./routes/list-forum-stats.route";
import { topicStatsRoute } from "./routes/list-topic-stats.route";
import { forumTopicsRoute } from "./routes/list-topics.route";
import { topicPinRoute, updateTopicPinRoute } from "./routes/pin.route";
import {
  markAllReadRoute,
  markTopicsReadRoute,
  topicReadsRoute,
} from "./routes/reads.route";
import { topicSlugRoute } from "./routes/show-topic-slug.route";
import { similarTopicsRoute } from "./routes/similar-topics.route";

export const forumModule = buildModule({
  name: "forum",
  routes: [
    forumFeedRoute,
    feedLiveRoute,
    forumStatsRoute,
    topicStatsRoute,
    topicSlugRoute,
    similarTopicsRoute,
    forumTopicsRoute,
    topicPinRoute,
    updateTopicPinRoute,
    topicReadsRoute,
    markTopicsReadRoute,
    markAllReadRoute,
  ],
  events: [...forumStatsEventListeners, ...forumFeedLiveEventListeners],
});
