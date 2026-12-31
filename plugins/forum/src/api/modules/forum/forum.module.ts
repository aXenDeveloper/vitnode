import { buildModule } from "@/api/builders";
import {
  forumFeedLiveEventListeners,
  forumSolutionEventListeners,
  forumStatsEventListeners,
} from "@/api/lib/events";
import { forumPollEventListeners } from "@/api/polls/listeners";

import { feedLiveRoute } from "./routes/feed-live.route";
import { feedModerationRoute } from "./routes/feed-moderation.route";
import { forumFeedRoute } from "./routes/list-feed.route";
import { forumStatsRoute } from "./routes/list-forum-stats.route";
import { topicStatsRoute } from "./routes/list-topic-stats.route";
import { forumTopicsRoute } from "./routes/list-topics.route";
import { topicPageRoute, topicViewerRoute } from "./routes/page-data.route";
import { topicPinRoute, updateTopicPinRoute } from "./routes/pin.route";
import { pollRoutes } from "./routes/polls.route";
import {
  markAllReadRoute,
  markTopicsReadRoute,
  topicLastReadRoute,
  topicReadsRoute,
} from "./routes/reads.route";
import { replyTemplateRoutes } from "./routes/reply-templates.route";
import { restructureRoutes } from "./routes/restructure.route";
import { topicSlugRoute } from "./routes/show-topic-slug.route";
import { similarTopicsRoute } from "./routes/similar-topics.route";
import {
  deleteTopicSolutionRoute,
  topicSolutionControlsRoute,
  topicSolutionRoute,
  updateTopicSolutionRoute,
} from "./routes/solution.route";
import { titleHistoryRoute } from "./routes/title-history.route";
import { topicStaffRoute } from "./routes/topic-staff.route";

export const forumModule = buildModule({
  name: "forum",
  routes: [
    forumFeedRoute,
    feedLiveRoute,
    feedModerationRoute,
    forumStatsRoute,
    topicStatsRoute,
    topicSlugRoute,
    titleHistoryRoute,
    similarTopicsRoute,
    forumTopicsRoute,
    topicPageRoute,
    topicViewerRoute,
    topicPinRoute,
    updateTopicPinRoute,
    topicStaffRoute,
    topicSolutionRoute,
    topicSolutionControlsRoute,
    updateTopicSolutionRoute,
    deleteTopicSolutionRoute,
    topicReadsRoute,
    topicLastReadRoute,
    markTopicsReadRoute,
    markAllReadRoute,
    ...pollRoutes,
    ...restructureRoutes,
    ...replyTemplateRoutes,
  ],
  events: [
    ...forumStatsEventListeners,
    ...forumFeedLiveEventListeners,
    ...forumSolutionEventListeners,
    ...forumPollEventListeners,
  ],
});
