import type { ContentTagChoice } from "@vitnode/api/content";

import { zodContentTagChoice } from "@vitnode/api/content/tags/schema";
import {
  emptyRichTextDocument,
  isRichTextEmpty,
  type RichTextDocument,
  zodRichTextDocument,
} from "@vitnode/core/content";
import { z } from "zod";

import { TOPIC_TAGS_MAX } from "@/content/tags";

export const TOPIC_FORM_FIELDS = ["title", "body", "forum", "tags"] as const;

export interface TopicFormValues {
  body: RichTextDocument;
  tags: ContentTagChoice[];
  title: string;
}

type TopicFormKey = "body.required" | "tags.max" | "title.max" | "title.min";

/** The topic fields, starting from `defaults` (the saved topic when editing). */
export const createTopicFormSchema = (
  t: (key: TopicFormKey) => string,
  defaults: TopicFormValues,
) =>
  z.object({
    title: z
      .string()
      .trim()
      .min(3, t("title.min"))
      .max(200, t("title.max"))
      .default(defaults.title),
    body: zodRichTextDocument
      .refine(doc => !isRichTextEmpty(doc), t("body.required"))
      .default(defaults.body),
    tags: z
      .array(zodContentTagChoice)
      .max(TOPIC_TAGS_MAX, t("tags.max"))
      .default(defaults.tags),
  });

export type TopicFormSchema = ReturnType<typeof createTopicFormSchema>;

/**
 * The create form's schema: the topic fields plus the forum it goes in, one of
 * `ids` - the forums the member may start a topic in. `selected` (a forum named
 * by the link) is the default when it is one of them; otherwise the member has
 * to choose one.
 */
export const createTopicCreateFormSchema = (
  t: (key: "forum.required" | TopicFormKey) => string,
  ids: string[],
  selected: string | undefined,
) => {
  const forum = z.enum(ids, { error: t("forum.required") });

  return createTopicFormSchema(t, {
    body: emptyRichTextDocument(),
    tags: [],
    title: "",
  }).extend({
    forum:
      selected !== undefined && ids.includes(selected)
        ? forum.default(selected)
        : forum,
  });
};

export type TopicCreateFormSchema = ReturnType<
  typeof createTopicCreateFormSchema
>;
