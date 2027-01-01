import { trackPromise } from "@vitnode/core/lib/track-promise";
import React from "react";

import type {
  ForumPollDescriptor,
  ForumPollViewer,
} from "@/polls/read-contract";

import type * as PollManageModule from "./poll-manage";
import type * as TopicPollModule from "./topic-poll";

import { TopicPollPending } from "./topic-poll-pending";

let topicPollModule: React.ReactPromise<typeof TopicPollModule> | undefined;

/**
 * The poll's code, loaded once and only by topics that have a poll. Once it
 * settles, the poll renders at once, without its placeholder.
 */
export const loadTopicPoll = () =>
  (topicPollModule ??= trackPromise(import("./topic-poll")));

let pollManageModule: React.ReactPromise<typeof PollManageModule> | undefined;

/** The code of Manage poll, only for a viewer with {@link hasPollControls}. */
export const loadPollManage = () =>
  (pollManageModule ??= trackPromise(import("./poll-manage")));

/** Whether Manage poll has anything to show to the viewer. */
export const hasPollControls = (viewer: ForumPollViewer) =>
  viewer.canEdit ||
  viewer.canClose ||
  viewer.canModerate ||
  viewer.held ||
  viewer.proposal !== null;

type TopicPollProps = React.ComponentProps<typeof TopicPollModule.default>;

const LoadedTopicPoll = (props: TopicPollProps) => {
  const { default: TopicPoll } = React.use(loadTopicPoll());

  return <TopicPoll {...props} />;
};

/** A topic's poll, behind a placeholder shaped like `pending` while its code loads. */
export const LazyTopicPoll = ({
  pending,
  ...props
}: TopicPollProps & { pending: ForumPollDescriptor }) => (
  <React.Suspense fallback={<TopicPollPending poll={pending} />}>
    <LoadedTopicPoll {...props} />
  </React.Suspense>
);
