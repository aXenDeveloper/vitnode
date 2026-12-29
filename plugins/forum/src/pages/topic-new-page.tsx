import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowLeftIcon,
  LockIcon,
  CalendarCheckIcon,
  PaperPlaneTiltIcon,
  PencilLineIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  AutoForm,
  type AutoFormOnSubmit,
  AutoFormSubmitButton,
  setFormFieldError,
} from "@vitnode/core/components/form/auto-form";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@vitnode/core/components/ui/empty";
import { useFormApi } from "@vitnode/core/components/ui/form";
import { parseContentPublicWriteRejection } from "@vitnode/core/content";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import {
  ContentRestrictionNotice,
  useIsPostingRestricted,
} from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink, useHrefNavigate } from "@vitnode/core/tanstack/link";
import { defineAuthenticatedRoute } from "@vitnode/core/tanstack/plugin-routes";
import {
  loadPageWidgets,
  PageWidgets,
  PageWidgetsZone,
} from "@vitnode/core/tanstack/widgets";
import React, { useState } from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";

import {
  FORUM_NEW_TOPIC_ZONE_IDS,
  forumNewTopicPage,
} from "@/editable-pages/forum-new-topic";
import { manifest } from "@/manifest.gen";
import { effectivePollResults } from "@/polls/forum-settings";

import type { Forum } from "./forum-data";
import type { TopicNewSearch } from "./forum-links";
import type { PollDraft, PollDraftErrors } from "./poll/poll-draft";
import type { TopicDestination } from "./topic-destinations";

import { isForumAccessLost, useForumRejection } from "./forum-errors";
import {
  FORUM_HREF,
  FORUM_SCHEDULED_HREF,
  topicEditHref,
  topicHref,
} from "./forum-links";
import {
  forumsQueryOptions,
  invalidateForumTopics,
  refetchForums,
} from "./forum-queries";
import { BackLink, forumPageCrumbs } from "./forum-ui";
import {
  pollErrorKeyOf,
  pollInputOf,
  validatePollDraft,
} from "./poll/poll-draft";
import { pollGrantsQueryOptions } from "./poll/poll-queries";
import {
  BodyField,
  isBodyReady,
  isTitleReady,
  PreviewDialog,
  ReadyFrame,
  submitTopicShortcut,
  TagsField,
  TitleField,
  useDraft,
} from "./topic-composer";
import { ComposerFrame } from "./topic-composer-ui";
import { canStartTopic, topicDestinations } from "./topic-destinations";
import { createTopicCreateFormSchema, TOPIC_FORM_FIELDS } from "./topic-form";
import { TopicForumField } from "./topic-forum-picker";
import {
  NewTopicPollPreview,
  NewTopicPollSection,
  pollSettingsOfForum,
} from "./topic-new-poll";
import {
  isTopicScheduleValue,
  resolveTopicSchedule,
  TOPIC_SCHEDULE_NOW,
  type TopicScheduleEligibility,
  topicScheduleEligibilityQueryOptions,
  TopicScheduleField,
  zodTopicScheduleValue,
} from "./topic-schedule";
import { TopicSimilarDropdown } from "./topic-similar";
import { loadTopicTagsMax } from "./topic-tag-limit";

interface TopicNewData {
  forums: Forum[];
  schedule: null | TopicScheduleEligibility;
  tagsMax: number;
}

const TopicNewBreadcrumb = () => {
  const t = useTranslations("@vitnode/forum.topics.new");

  return <span>{t("title")}</span>;
};

export const route = defineAuthenticatedRoute<TopicNewData, TopicNewSearch>({
  load: async ({ context }) => {
    const [forums, tagsMax, schedule] = await Promise.all([
      context.queryClient.query(forumsQueryOptions(context.locale)),
      loadTopicTagsMax(context.queryClient),
      // Private to the viewer: a request-scoped query on a route that is never
      // publicly cached. A failure only hides the Schedule choice.
      context.queryClient
        .query({
          ...topicScheduleEligibilityQueryOptions(context.auth.user.id),
          staleTime: "static",
        })
        .catch(() => null),
      // Never throws: without a layout the page renders without its zones.
      loadPageWidgets(context.queryClient, forumNewTopicPage),
    ]);

    return { forums, schedule, tagsMax };
  },

  head: ({ t }) => ({
    description: t("@vitnode/forum.topics.new.desc"),
    robots: "noindex, nofollow",
    title: t("@vitnode/forum.topics.new.title"),
  }),

  breadcrumb: forumPageCrumbs(TopicNewBreadcrumb),
});

/** The title field with similar topics under it while it has focus. */
const TitleWithSimilar = ({
  children,
  forums,
}: {
  children: React.ReactNode;
  forums: Forum[];
}) => (
  <TopicSimilarDropdown forums={forums} title={useDraft().title ?? ""}>
    {children}
  </TopicSimilarDropdown>
);

const NewTopicReadyFrame = ({ poll }: { poll: null | PollDraft }) => {
  const t = useTranslations("@vitnode/forum.topics.new");
  const { body, forum, title } = useDraft();

  return (
    <ReadyFrame
      rows={[
        { id: "forum", label: t("checks.forum"), ok: !!forum },
        { id: "title", label: t("checks.title"), ok: isTitleReady(title) },
        { id: "body", label: t("checks.body"), ok: isBodyReady(body) },
        ...(poll
          ? [
              {
                id: "poll",
                label: t("checks.poll"),
                ok: Object.keys(validatePollDraft(poll)).length === 0,
              },
            ]
          : []),
      ]}
      title={t("frames.ready")}
    />
  );
};

const LiveForumField = (
  props: ItemAutoFormComponentProps & { forums: TopicDestination[] },
) => {
  const t = useTranslations("@vitnode/forum.topics.new.no_access");

  return (
    <>
      {props.forums.length === 0 ? (
        <Alert role="alert" variant="warning">
          <AlertDescription>{t("draft")}</AlertDescription>
        </Alert>
      ) : null}
      <TopicForumField {...props} title={useDraft().title ?? ""} />
    </>
  );
};

/** No forum exists yet, or none takes topics from this member. */
/** The submit button follows the choice: Post topic, or Schedule topic. */
const SubmitLabel = () => {
  const t = useTranslations("@vitnode/forum.topics");
  const { form } = useFormApi();
  const schedule = useSelector(form.store, state => {
    const value = (state.values as { schedule?: unknown }).schedule;

    return isTopicScheduleValue(value) ? value.mode : "now";
  });

  return (
    <>
      <ActionSwapIcon value={schedule}>
        {schedule === "later" ? (
          <CalendarCheckIcon aria-hidden="true" weight="duotone" />
        ) : (
          <PaperPlaneTiltIcon aria-hidden="true" weight="duotone" />
        )}
      </ActionSwapIcon>
      <ActionSwapText value={schedule}>
        {schedule === "later" ? t("schedule.submit") : t("new.submit")}
      </ActionSwapText>
    </>
  );
};

const NoForums = ({ reason }: { reason: "no_access" | "no_forums" }) => {
  const t = useTranslations("@vitnode/forum.topics.new");

  return (
    <div className="container mx-auto flex max-w-3xl px-4 py-8 md:py-12">
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia
            variant="icon"
            illustration={reason === "no_access" ? "security" : "navigation"}
          >
            {reason === "no_access" ? (
              <LockIcon aria-hidden="true" weight="duotone" />
            ) : (
              <TreeStructureIcon aria-hidden="true" weight="duotone" />
            )}
          </EmptyMedia>
          <EmptyTitle render={<h1 />}>{t(`${reason}.title`)}</EmptyTitle>
          <EmptyDescription>{t(`${reason}.desc`)}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <HrefLink
            className={buttonVariants({ variant: "outline" })}
            href={FORUM_HREF}
          >
            <ArrowLeftIcon aria-hidden="true" />
            {t("no_forums.action")}
          </HrefLink>
        </EmptyContent>
      </Empty>
    </div>
  );
};

/**
 * Start a topic, laid out like the AdminCP article editor: the topic in the
 * main frame, with similar topics in a panel under the title while it has
 * focus, and where it goes plus a readiness checklist in the side column. Only
 * forums that take topics from the member can be chosen.
 */
const TopicNewPage = ({
  loaderData: { forums, schedule, tagsMax },
  search,
}: PluginRoutePageProps<TopicNewData, TopicNewSearch>) => {
  const isRestricted = useIsPostingRestricted();
  const t = useTranslations("@vitnode/forum.topics");
  // Offered when a role allows it; shown disabled with a warning when the
  // scheduler is down, so Schedule never quietly turns into Post now.
  const scheduling =
    schedule && (schedule.allowed || schedule.reason === "runner")
      ? schedule
      : null;
  const tForm = useTranslations("@vitnode/forum.topics.form");
  const tErrors = useTranslations("@vitnode/forum.forums.errors");
  const rejectTopic = useForumRejection(TOPIC_FORM_FIELDS);
  const [isLeaving, setIsLeaving] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useHrefNavigate();
  const user = useSessionQuery().data?.user;
  // Kept here, outside the form, so a failed submit keeps everything typed.
  const [poll, setPoll] = useState<null | PollDraft>(null);
  const [pollErrors, setPollErrors] = useState<PollDraftErrors>({});
  const grants = useQuery(pollGrantsQueryOptions(user?.id ?? null));
  const pollFrameRef = React.useRef<HTMLDivElement>(null);
  const router = useRouter();
  const locale = useLocale();
  const destinations = React.useMemo(() => topicDestinations(forums), [forums]);
  const formSchema = React.useMemo(
    () =>
      createTopicCreateFormSchema(
        tForm,
        destinations.map(forum => String(forum.id)),
        search.forum === undefined ? undefined : String(search.forum),
        tagsMax,
      ).extend({
        schedule: zodTopicScheduleValue.default(TOPIC_SCHEDULE_NOW),
      }),
    // The destinations, the link's forum and the tag limit decide the schema;
    // `tForm` is stable.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [destinations, search.forum, tagsMax],
  );
  // Once the composer is up it stays up: losing the last forum mid-draft must
  // not throw the draft away.
  const [composing, setComposing] = useState(destinations.length > 0);
  if (!composing && destinations.length > 0) setComposing(true);

  if (!composing) {
    return <NoForums reason={forums.length > 0 ? "no_access" : "no_forums"} />;
  }

  const onSubmit: AutoFormOnSubmit<typeof formSchema> = async (
    { forum, schedule: choice, tags, ...values },
    form,
  ) => {
    const resolved =
      scheduling && choice.mode === "later"
        ? resolveTopicSchedule(choice, scheduling)
        : ({ kind: "now" } as const);
    if (resolved.kind !== "now" && resolved.kind !== "ready") {
      // The panel already says what is wrong; this keeps focus and screen
      // readers on it instead of posting now by mistake.
      setFormFieldError(form, "schedule", tForm(`schedule.${resolved.kind}`));

      return;
    }

    const topicValues = {
      ...values,
      forum: Number(forum),
      tags: tags.map(tag => tag.id),
    };
    const topic = {
      values: topicValues,
      ...(resolved.kind === "ready" ? { schedule: resolved.request } : {}),
    };
    const forumSettings = pollSettingsOfForum(forums, forum);
    if (poll && !forumSettings.polls) {
      setPollErrors({ poll: "polls_disabled" });
      pollFrameRef.current?.scrollIntoView({ block: "start" });

      return;
    }
    if (poll) {
      const problems = validatePollDraft(poll);
      setPollErrors(problems);
      if (Object.keys(problems).length > 0) {
        pollFrameRef.current?.scrollIntoView({ block: "start" });

        return;
      }
    }
    // Without a poll a topic takes the Content Engine's own route; with one,
    // the forum's, which writes both in one transaction.
    const res = poll
      ? await fetcher({
          plugin: manifest.id,
          method: "post",
          module: "forum",
          path: "/topics/poll",
          args: {
            body: {
              poll: pollInputOf({
                ...poll,
                results: effectivePollResults(poll.results, forumSettings),
              }),
              topic,
            },
          },
        })
      : await fetcher({
          plugin: manifest.id,
          method: "post",
          module: "content/topics",
          path: "/",
          args: { body: topic },
        });

    if (res.status === 201) {
      const record = await res.json();
      setIsLeaving(true);
      await invalidateForumTopics(queryClient);
      if (record.schedule) {
        toast.success(
          t(
            record.schedule.status === "awaiting_approval"
              ? "schedule.created.awaiting_title"
              : "schedule.created.title",
          ),
          {
            description: t(
              record.schedule.status === "awaiting_approval"
                ? "schedule.created.awaiting_desc"
                : "schedule.created.desc",
              { title: values.title },
            ),
          },
        );
        await navigate(FORUM_SCHEDULED_HREF);

        return;
      }
      // Only a published topic has a public page. A pending or draft one
      // opens its edit page, whose loader reads the approval state.
      await navigate(
        record.status === "published" && record.slug !== null
          ? topicHref(record.slug, { created: true })
          : topicEditHref(record.id),
      );

      return;
    }

    if (res.status === 409) {
      setFormFieldError(form, "title", tErrors("unique"));

      return;
    }

    if (
      poll &&
      (res.status === 400 || res.status === 403 || res.status === 422)
    ) {
      const rejection = parseContentPublicWriteRejection(
        await res
          .clone()
          .json()
          .catch(() => null),
      );
      const issues = (rejection?.issues ?? []).filter(
        issue => issue.field?.startsWith("poll") ?? false,
      );
      if (issues.length > 0) {
        setPollErrors(
          Object.fromEntries(
            issues.map(issue => [pollErrorKeyOf(issue.field), issue.code]),
          ),
        );
        pollFrameRef.current?.scrollIntoView({ block: "start" });

        return;
      }
    }

    const accessLost = await isForumAccessLost(res);
    await rejectTopic(res, form);
    if (!accessLost) return;

    // The forum closed to this member while they wrote. Offer what is open
    // now and let them choose again; the draft and the poll stay.
    const latest = await refetchForums(queryClient, locale).catch(() => null);
    if (!latest) return;
    await router.invalidate();
    if (latest.some(item => String(item.id) === forum && canStartTopic(item))) {
      return;
    }
    // Not validated here, or "Choose a forum" would double the reason below.
    form.setFieldValue("forum", undefined, { dontValidate: true });
    // With none left the notice above the picker says so instead.
    if (latest.some(canStartTopic)) {
      setFormFieldError(form, "forum", tErrors("issues.forum_no_new_topics"));
    }
  };

  const pollFrame = (
    <NewTopicPollSection
      canCreate={grants.data?.canCreate === true}
      errors={pollErrors}
      forums={forums}
      frameRef={pollFrameRef}
      onChange={next => {
        setPoll(next);
        if (Object.keys(pollErrors).length) setPollErrors({});
      }}
      onRemove={() => {
        setPoll(null);
        setPollErrors({});
      }}
      poll={poll}
    />
  );

  return (
    <PageWidgets page={forumNewTopicPage}>
      <div className="container mx-auto flex flex-col px-4 py-8 md:py-10">
        <AutoForm
          aria-busy={isLeaving}
          fields={[
            { id: "title", component: props => <TitleField {...props} /> },
            {
              id: "forum",
              component: props => (
                <LiveForumField {...props} forums={destinations} />
              ),
            },
            { id: "body", component: props => <BodyField {...props} /> },
            {
              id: "tags",
              component: props => <TagsField {...props} max={tagsMax} />,
            },
            {
              id: "schedule",
              component: props =>
                scheduling ? (
                  <TopicScheduleField {...props} eligibility={scheduling} />
                ) : null,
            },
          ]}
          formSchema={formSchema}
          layout={fields => (
            <div className="flex flex-col gap-6">
              <header className="flex min-w-0 flex-col items-start gap-1.5">
                <BackLink href={FORUM_HREF}>{t("new.back")}</BackLink>
                <h1 className="text-foreground text-3xl font-semibold tracking-tight text-balance">
                  {t("new.title")}
                </h1>
                <p className="text-muted-foreground leading-relaxed text-pretty">
                  {t("new.desc")}
                </p>
              </header>

              <ContentRestrictionNotice />

              <PageWidgetsZone
                className="flex flex-col gap-4"
                id={FORUM_NEW_TOPIC_ZONE_IDS.header}
              />

              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
                <div className="flex min-w-0 flex-col gap-6">
                  <ComposerFrame
                    description={
                      user
                        ? t("new.posting_as", { name: user.name })
                        : undefined
                    }
                    icon={PencilLineIcon}
                    panelClassName="gap-6 p-4 sm:p-6"
                    title={t("new.frames.topic")}
                  >
                    <TitleWithSimilar forums={forums}>
                      {fields.title}
                    </TitleWithSimilar>
                    {fields.body}
                    {fields.tags}
                  </ComposerFrame>
                  {pollFrame}
                </div>

                <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                  <PageWidgetsZone
                    className="flex flex-col gap-4"
                    id={FORUM_NEW_TOPIC_ZONE_IDS.sidebarTop}
                  />
                  <ComposerFrame
                    icon={TreeStructureIcon}
                    title={t("new.frames.forum")}
                  >
                    {fields.forum}
                  </ComposerFrame>
                  {fields.schedule}
                  <NewTopicReadyFrame poll={poll} />
                  <PageWidgetsZone
                    className="flex flex-col gap-4"
                    id={FORUM_NEW_TOPIC_ZONE_IDS.sidebarBottom}
                  />
                </aside>

                {/* Under the editor on wide screens; last on phones, after the
                    forum picker the post needs. */}
                <div className="flex items-center justify-end gap-2 max-sm:*:flex-1 lg:col-start-1">
                  <PreviewDialog
                    extra={
                      poll ? (
                        <React.Suspense fallback={null}>
                          <NewTopicPollPreview forums={forums} poll={poll} />
                        </React.Suspense>
                      ) : undefined
                    }
                    forums={forums}
                  />
                  <AutoFormSubmitButton
                    aria-keyshortcuts="Control+Enter Meta+Enter"
                    disabled={isLeaving || isRestricted}
                  >
                    <SubmitLabel />
                  </AutoFormSubmitButton>
                </div>
              </div>
            </div>
          )}
          onKeyDown={submitTopicShortcut}
          onSubmit={onSubmit}
        />
      </div>
    </PageWidgets>
  );
};

export default TopicNewPage;
