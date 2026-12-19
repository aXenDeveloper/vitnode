import { buildModule } from "@/api/builders";
import {
  forumFeedLiveEventListeners,
  forumSolutionEventListeners,
  forumStatsEventListeners,
} from "@/api/lib/events";

import { feedLiveRoute } from "./routes/feed-live.route";
import { feedModerationRoute } from "./routes/feed-moderation.route";
import { forumFeedRoute } from "./routes/list-feed.route";
import { forumStatsRoute } from "./routes/list-forum-stats.route";
import { topicStatsRoute } from "./routes/list-topic-stats.route";
import { forumTopicsRoute } from "./routes/list-topics.route";
import { topicPageRoute, topicViewerRoute } from "./routes/page-data.route";
import { topicPinRoute, updateTopicPinRoute } from "./routes/pin.route";
import {
  markAllReadRoute,
  markTopicsReadRoute,
  topicReadsRoute,
} from "./routes/reads.route";
import { topicSlugRoute } from "./routes/show-topic-slug.route";
import { similarTopicsRoute } from "./routes/similar-topics.route";
import {
  deleteTopicSolutionRoute,
  topicSolutionControlsRoute,
  topicSolutionRoute,
  updateTopicSolutionRoute,
} from "./routes/solution.route";

export const forumModule = buildModule({
  name: "forum",
  routes: [
    forumFeedRoute,
    feedLiveRoute,
    feedModerationRoute,
    forumStatsRoute,
    topicStatsRoute,
    topicSlugRoute,
    similarTopicsRoute,
    forumTopicsRoute,
    topicPageRoute,
    topicViewerRoute,
    topicPinRoute,
    updateTopicPinRoute,
    topicSolutionRoute,
    topicSolutionControlsRoute,
    updateTopicSolutionRoute,
    deleteTopicSolutionRoute,
    topicReadsRoute,
    markTopicsReadRoute,
    markAllReadRoute,
  ],
  events: [
    ...forumStatsEventListeners,
    ...forumFeedLiveEventListeners,
    ...forumSolutionEventListeners,
  ],
});
