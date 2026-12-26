import { containerChoices } from "@vitnode/api/content/container-choices";

/** The prefix lives on the topic, never in the tag vocabulary or title. */
export const TOPIC_PREFIX_MAX = 32;

/** Non-localized labels configured for this forum, in administrator order. */
export const topicPrefixes = (raw: unknown) => [
  ...containerChoices(raw, TOPIC_PREFIX_MAX),
];
