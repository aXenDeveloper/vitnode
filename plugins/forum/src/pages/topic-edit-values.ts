import { validAnswers } from "@vitnode/api/content/containers/questions";

import type { TopicFormValues } from "./topic-form";

import { topicAnswersFor } from "./topic-fields";

/** The API applies each proposal to the stored topic, not to the previous proposal. */
export function topicEditValues(
  values: TopicFormValues,
  {
    config,
    initialAnswers,
    storedAnswers,
  }: {
    config: unknown;
    initialAnswers: string;
    storedAnswers: string | null | undefined;
  },
) {
  const patch = {
    title: values.title,
    body: values.body,
    prefix: values.prefix,
    tags: values.tags.map(tag => tag.id),
  };

  // A new template must not invalidate or rewrite a title-only edit.
  if (values.topicAnswers === (storedAnswers ?? "")) return patch;

  if (values.topicAnswers === initialAnswers) {
    // Carry a pending replacement (including an explicit clear) verbatim.
    // Projecting stale answers onto today's fields could silently drop data.
    const topicAnswers = initialAnswers || null;
    return validAnswers(config, topicAnswers)
      ? { ...patch, topicAnswers }
      : "stale";
  }

  const answers = topicAnswersFor(config, values.topicAnswers);
  return answers.valid ? { ...patch, topicAnswers: answers.value } : "invalid";
}
