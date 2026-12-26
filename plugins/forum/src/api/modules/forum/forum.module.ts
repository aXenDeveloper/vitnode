import { buildModule } from "@/api/builders";
import {
  forumFeedLiveEventListeners,
  forumSolutionEventListeners,
  forumStatsEventListeners,
} from "@/api/lib/events";
import { forumPollEventListeners } from "@/api/polls/listeners";

import { autoCloseCron } from "./auto-close";
import { feedLiveRoute } from "./routes/feed-live.route";
import { feedModerationRoute } from "./routes/feed-moderation.route";
import { leaderboardRoute } from "./routes/leaderboards.route";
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
import { restructureRoutes } from "./routes/restructure.route";
import { topicSlugRoute } from "./routes/show-topic-slug.route";
import { similarTopicsRoute } from "./routes/similar-topics.route";
import {
  deleteTopicSolutionRoute,
  topicSolutionControlsRoute,
  topicSolutionRoute,
  updateTopicSolutionRoute,
} from "./routes/solution.route";
import {
  staffRepliesRoute,
  setStaffReplyRoute,
} from "./routes/staff-replies.route";

export const forumModule = buildModule({
  name: "forum",
  cronJobs: [autoCloseCron],
  routes: [
    leaderboardRoute,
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
    staffRepliesRoute,
    setStaffReplyRoute,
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
  ],
  events: [
    ...forumStatsEventListeners,
    ...forumFeedLiveEventListeners,
    ...forumSolutionEventListeners,
    ...forumPollEventListeners,
  ],
});
