import type { ContentTagChoice } from "@vitnode/api/content";
import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";

import { EyeIcon, HashIcon, ListChecksIcon } from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { AutoFormLabel } from "@vitnode/core/components/form/common/label";
import { AutoFormEditor } from "@vitnode/core/components/form/fields/editor";
import { RichTextContent } from "@vitnode/core/components/rich-text";
import { ContentTagInput } from "@vitnode/core/components/tags/tag-input";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vitnode/core/components/ui/dialog";
import {
  FormControl,
  FormMessage,
  useFormApi,
  useFormField,
} from "@vitnode/core/components/ui/form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@vitnode/core/components/ui/input-group";
import { isRichTextEmpty, type RichTextDocument } from "@vitnode/core/content";
import { lineIcon } from "@vitnode/core/lib/line-icon";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { topicRef } from "@/content/refs";

import type { Forum } from "./forum-data";

import { TopicAnswers } from "./topic-answers";
import { CheckMark, ComposerFrame, ProgressMeter } from "./topic-composer-ui";
import { topicAnswersFor } from "./topic-fields";
import { ForumLabel } from "./topic-forum-picker";

const ListChecksLineIcon = lineIcon(ListChecksIcon);

// The pieces the create and edit pages share inside their `AutoForm`.

export const TITLE_MAX = 200;

interface TopicDraft {
  body?: RichTextDocument;
  topicAnswers?: string;
  forum?: string;
  tags?: ContentTagChoice[];
  title?: string;
}

/** The form's values as they are typed, for the checklist and the preview. */
export const useDraft = (): TopicDraft => {
  const { form } = useFormApi();

  return useSelector(form.store, state => state.values) as TopicDraft;
};

export const isTitleReady = (title = "") => {
  const length = title.trim().length;

  return length >= 3 && length <= TITLE_MAX;
};

export const isBodyReady = (body: RichTextDocument | undefined) =>
  !!body && !isRichTextEmpty(body);

export const submitTopicShortcut = (
  event: React.KeyboardEvent<HTMLFormElement>,
) => {
  // The editor handles Mod+Enter itself and marks the key handled.
  if (
    !event.defaultPrevented &&
    (event.metaKey || event.ctrlKey) &&
    event.key === "Enter"
  ) {
    event.preventDefault();
    event.currentTarget.requestSubmit();
  }
};

export const BodyField = (props: ItemAutoFormComponentProps) => {
  const t = useTranslations("@vitnode/forum.topics.form.body");
  return (
    <AutoFormEditor
      {...props}
      className="[&_.tiptap]:min-h-72"
      description={t("desc")}
      disableScroll
      format="json"
      uploads={{ contentType: topicRef.id, files: true, videos: true }}
      label={t("label")}
    />
  );
};

/** The title as one large line with a character count. */
export const TitleField = ({
  field,
  otherProps,
}: ItemAutoFormComponentProps) => {
  const t = useTranslations("@vitnode/forum.topics.form.title");
  const { formDescriptionId, formItemId } = useFormField();
  const value = typeof field.value === "string" ? field.value : "";

  return (
    <div className="flex flex-col gap-2">
      <label
        className="text-foreground text-sm font-medium"
        htmlFor={formItemId}
      >
        {t("label")}
      </label>
      <InputGroup className="h-11">
        <FormControl>
          <InputGroupInput
            autoComplete="off"
            className="text-base font-medium md:text-base"
            maxLength={otherProps.maxLength}
            name={field.name}
            onBlur={field.onBlur}
            onChange={event => {
              field.onChange(event.target.value);
            }}
            onKeyDown={event => {
              // A title is one line: Enter moves on to the message instead of
              // posting half a topic.
              if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
                event.preventDefault();
                event.currentTarget.form
                  ?.querySelector<HTMLElement>('[contenteditable="true"]')
                  ?.focus();
              }
            }}
            placeholder={t("placeholder")}
            value={value}
          />
        </FormControl>
        <InputGroupAddon align="inline-end">
          <span
            className={cn(
              "text-muted-foreground text-xs tabular-nums",
              value.length > TITLE_MAX - 20 && "text-foreground",
            )}
          >
            {value.length}/{TITLE_MAX}
          </span>
        </InputGroupAddon>
      </InputGroup>
      <p
        className="text-muted-foreground text-xs leading-relaxed"
        id={formDescriptionId}
      >
        {t("desc")}
      </p>
      <FormMessage />
    </div>
  );
};

/**
 * The topic's tags: picked from the vocabulary staff curate, up to the site's
 * limit `max`, with removable chips, keyboard and paste support.
 * Members whose roles may suggest tags can add a new one there; it waits for
 * staff approval.
 */
export const TagsField = ({
  field,
  max,
}: ItemAutoFormComponentProps & { max: number }) => {
  const t = useTranslations("core.tags");
  const { error, formDescriptionId, formItemId, formMessageId } =
    useFormField();
  const value = Array.isArray(field.value)
    ? (field.value as ContentTagChoice[])
    : [];

  return (
    <div className="flex flex-col gap-2">
      <AutoFormLabel isOptional tip={t("tip", { max })}>
        {t("label")}
      </AutoFormLabel>
      <ContentTagInput
        aria-describedby={
          error ? `${formDescriptionId} ${formMessageId}` : formDescriptionId
        }
        aria-invalid={!!error}
        id={formItemId}
        max={max}
        onChange={tags => {
          field.onChange(tags);
        }}
        value={value}
      />
      <FormMessage />
    </div>
  );
};

/** A checklist frame: a progress bar over rows that tick as they are met. */
export const ReadyFrame = ({
  rows,
  title,
}: {
  rows: { id: string; label: string; ok: boolean }[];
  title: string;
}) => {
  const t = useTranslations("@vitnode/forum.topics.new.checks");
  const done = rows.filter(row => row.ok).length;

  return (
    <ComposerFrame
      action={
        <span className="text-muted-foreground text-sm tabular-nums">
          {done}/{rows.length}
        </span>
      }
      icon={ListChecksLineIcon}
      panelClassName="gap-3"
      title={title}
    >
      <ProgressMeter done={done} total={rows.length} />
      <ul className="flex flex-col gap-2.5">
        {rows.map(row => (
          <li
            className="flex items-center gap-2.5 text-sm leading-relaxed"
            key={row.id}
          >
            <CheckMark ok={row.ok} />
            <span
              className={cn(
                "transition-colors duration-200",
                row.ok ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {row.label}
            </span>
            <span className="sr-only">{row.ok ? t("done") : t("todo")}</span>
          </li>
        ))}
      </ul>
    </ComposerFrame>
  );
};

/**
 * The draft as readers will see it, in a dialog. The forum is the one chosen
 * in the form, or `forumId` when the form has no forum field.
 */
export const PreviewDialog = ({
  extra,
  forumId,
  forums,
}: {
  /** Shown under the message, such as the poll being added. */
  extra?: React.ReactNode;
  forumId?: number;
  forums: Forum[];
}) => {
  const t = useTranslations("@vitnode/forum.topics.new.preview");
  const { body, forum, tags, title, topicAnswers } = useDraft();
  const shownTags = (tags ?? []).filter(tag => !tag.pending);
  const selectedId = forumId === undefined ? forum : String(forumId);
  const selected = React.useMemo(
    () => forums.find(item => String(item.id) === selectedId),
    [forums, selectedId],
  );
  const shownTitle = title?.trim() ?? "";

  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="outline" />}>
        <EyeIcon aria-hidden="true" weight="duotone" />
        {t("action")}
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogDescription className="flex min-h-6 items-center">
            {selected ? <ForumLabel forum={selected} /> : t("no_forum")}
          </DialogDescription>
          <DialogTitle className="text-2xl font-semibold tracking-tight text-balance break-words">
            {shownTitle === "" ? t("untitled") : shownTitle}
          </DialogTitle>
          {shownTags.length > 0 ? (
            // As readers will see them, without the links a preview cannot
            // follow - and without suggestions staff have not approved yet.
            <ul className="flex flex-wrap gap-1.5">
              {shownTags.map(tag => (
                <li
                  className="bg-muted text-muted-foreground flex h-7 items-center gap-1 rounded-md px-2.5 text-sm font-medium"
                  key={tag.id}
                >
                  <HashIcon
                    aria-hidden="true"
                    className="size-3.5"
                    weight="duotone"
                  />
                  {tag.label}
                </li>
              ))}
            </ul>
          ) : null}
        </DialogHeader>
        <TopicAnswers
          config={selected?.metadata.topicFields}
          raw={
            topicAnswersFor(selected?.metadata.topicFields, topicAnswers).value
          }
        />
        {isBodyReady(body) ? (
          <RichTextContent
            className="text-foreground leading-relaxed text-pretty"
            content={body}
          />
        ) : (
          <p className="text-muted-foreground leading-relaxed">
            {t("no_message")}
          </p>
        )}
        {extra}
      </DialogContent>
    </Dialog>
  );
};
