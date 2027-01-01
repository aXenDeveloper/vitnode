import type { ContentTagChoice } from "@vitnode/api/content";

import { contentTagsWithinLimit } from "@vitnode/api/content/tags/normalize";
import { zodContentTagChoice } from "@vitnode/api/content/tags/schema";
import {
  emptyRichTextDocument,
  isRichTextEmpty,
  type RichTextDocument,
  zodRichTextDocument,
} from "@vitnode/core/content";
import { z } from "zod";

export const TOPIC_FORM_FIELDS = [
  "title",
  "body",
  "forum",
  "tags",
  "prefix",
  "topicAnswers",
] as const;

export interface TopicFormValues {
  body: RichTextDocument;
  /** A prefix id. */
  prefix?: null | number;
  tags: ContentTagChoice[];
  title: string;
  topicAnswers: string;
}

type TopicFormKey = "body.required" | "tags.max" | "title.max" | "title.min";

/** The server's rule for tags; see `contentTagsWithinLimit`. */
export interface TopicTagLimit {
  /** The tags the saved topic carries: they stay, also above `max`. */
  current?: readonly number[];
  max: number;
}

/** The topic fields, starting from `defaults` (the saved topic when editing). */
export const createTopicFormSchema = (
  t: (key: TopicFormKey, values?: { max: number }) => string,
  defaults: TopicFormValues,
  { current = [], max }: TopicTagLimit,
) =>
  z.object({
    prefix: z
      .number()
      .nullable()
      .default(defaults.prefix ?? null),
    topicAnswers: z.string().default(defaults.topicAnswers),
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
      .refine(
        tags =>
          contentTagsWithinLimit({
            current,
            ids: tags.map(tag => tag.id),
            max,
          }),
        t("tags.max", { max }),
      )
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
  t: (key: "forum.required" | TopicFormKey, values?: { max: number }) => string,
  ids: string[],
  selected: string | undefined,
  tagsMax: number,
) => {
  const forum = z.enum(ids, { error: t("forum.required") });

  return createTopicFormSchema(
    t,
    { body: emptyRichTextDocument(), tags: [], title: "", topicAnswers: "" },
    { max: tagsMax },
  ).extend({
    forum:
      selected !== undefined && ids.includes(selected)
        ? forum.default(selected)
        : forum,
  });
};

export type TopicCreateFormSchema = ReturnType<
  typeof createTopicCreateFormSchema
>;
