import type { ItemAutoFormComponentProps } from "@vitnode/core/components/form/auto-form";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import {
  ArrowLeftIcon,
  CalendarCheckIcon,
  PaperPlaneTiltIcon,
  PencilLineIcon,
  TreeStructureIcon,
} from "@phosphor-icons/react/ssr";
import { useSelector } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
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
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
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
import { useTranslations } from "use-intl";

import {
  FORUM_NEW_TOPIC_ZONE_IDS,
  forumNewTopicPage,
} from "@/editable-pages/forum-new-topic";
import { manifest } from "@/manifest.gen";

import type { Forum } from "./forum-data";
import type { TopicNewSearch } from "./forum-links";

import { useForumRejection } from "./forum-errors";
import {
  FORUM_HREF,
  FORUM_SCHEDULED_HREF,
  topicEditHref,
  topicHref,
} from "./forum-links";
import { forumsQueryOptions, invalidateForumTopics } from "./forum-queries";
import { forumPageCrumbs } from "./forum-ui";
import {
  BodyField,
  isBodyReady,
  isTitleReady,
  PreviewDialog,
  ReadyFrame,
  submitTopicShortcut,
  TitleField,
  useDraft,
} from "./topic-composer";
import { ComposerFrame } from "./topic-composer-ui";
import { createTopicCreateFormSchema, TOPIC_FORM_FIELDS } from "./topic-form";
import { TopicForumField } from "./topic-forum-picker";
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

interface TopicNewData {
  forums: Forum[];
  /** `null` when it could not be read: the composer then offers Post now only. */
  schedule: null | TopicScheduleEligibility;
}

const TopicNewBreadcrumb = () => {
  const t = useTranslations("@vitnode/forum.topics.new");

  return <span>{t("title")}</span>;
};

export const route = defineAuthenticatedRoute<TopicNewData, TopicNewSearch>({
  load: async ({ context }) => {
    const [forums, schedule] = await Promise.all([
      context.queryClient.query(forumsQueryOptions(context.locale)),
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

    return { forums, schedule };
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

const NewTopicReadyFrame = () => {
  const t = useTranslations("@vitnode/forum.topics.new");
  const { body, forum, title } = useDraft();

  return (
    <ReadyFrame
      rows={[
        { id: "forum", label: t("checks.forum"), ok: !!forum },
        { id: "title", label: t("checks.title"), ok: isTitleReady(title) },
        { id: "body", label: t("checks.body"), ok: isBodyReady(body) },
      ]}
      title={t("frames.ready")}
    />
  );
};

const LiveForumField = (
  props: ItemAutoFormComponentProps & { forums: Forum[] },
) => <TopicForumField {...props} title={useDraft().title ?? ""} />;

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

const NoForums = () => {
  const t = useTranslations("@vitnode/forum.topics.new.no_forums");

  return (
    <div className="container mx-auto flex max-w-3xl px-4 py-8 md:py-12">
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TreeStructureIcon aria-hidden="true" weight="duotone" />
          </EmptyMedia>
          <EmptyTitle render={<h1 />}>{t("title")}</EmptyTitle>
          <EmptyDescription>{t("desc")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <HrefLink
            className={buttonVariants({ variant: "outline" })}
            href={FORUM_HREF}
          >
            {t("action")}
          </HrefLink>
        </EmptyContent>
      </Empty>
    </div>
  );
};

/**
 * Start a topic, laid out like the AdminCP article editor: the topic in the
 * main frame, with similar topics in a panel under the title while it has
 * focus, and where it goes plus a readiness checklist in the side column.
 */
const TopicNewPage = ({
  loaderData: { forums, schedule },
  search,
}: PluginRoutePageProps<TopicNewData, TopicNewSearch>) => {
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
  const [first, ...rest] = forums.map(forum => String(forum.id));
  const formSchema = React.useMemo(
    () =>
      first === undefined
        ? null
        : createTopicCreateFormSchema(
            tForm,
            [first, ...rest],
            search.forum === undefined ? undefined : String(search.forum),
          ).extend({
            schedule: zodTopicScheduleValue.default(TOPIC_SCHEDULE_NOW),
          }),
    // The forum list and the link's forum decide the schema; `tForm` is stable.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    [forums, search.forum],
  );

  if (!formSchema) return <NoForums />;

  const onSubmit: AutoFormOnSubmit<NonNullable<typeof formSchema>> = async (
    { forum, schedule: choice, ...values },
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

    const res = await fetcher({
      plugin: manifest.id,
      method: "post",
      module: "content/topics",
      path: "/",
      args: {
        body: {
          values: { ...values, forum: Number(forum) },
          ...(resolved.kind === "ready" ? { schedule: resolved.request } : {}),
        },
      },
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

    await rejectTopic(res, form);
  };

  return (
    <PageWidgets page={forumNewTopicPage}>
      <div className="container mx-auto flex max-w-6xl flex-col px-4 py-8 md:py-10">
        <AutoForm
          aria-busy={isLeaving}
          fields={[
            { id: "title", component: props => <TitleField {...props} /> },
            {
              id: "forum",
              component: props => <LiveForumField {...props} forums={forums} />,
            },
            { id: "body", component: props => <BodyField {...props} /> },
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
              <header className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <HrefLink
                    className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 text-sm underline-offset-4 transition-colors duration-150 hover:underline"
                    href={FORUM_HREF}
                  >
                    <ArrowLeftIcon
                      aria-hidden="true"
                      className="size-4"
                      weight="duotone"
                    />
                    {t("new.back")}
                  </HrefLink>
                  <h1 className="text-foreground text-3xl font-semibold tracking-tight text-balance">
                    {t("new.title")}
                  </h1>
                  <p className="text-muted-foreground leading-relaxed text-pretty">
                    {t("new.desc")}
                  </p>
                </div>
                <div className="flex w-full items-center gap-2 max-sm:*:flex-1 sm:w-auto">
                  <PreviewDialog forums={forums} />
                  <AutoFormSubmitButton
                    aria-keyshortcuts="Control+Enter Meta+Enter"
                    disabled={isLeaving}
                  >
                    <SubmitLabel />
                  </AutoFormSubmitButton>
                </div>
              </header>

              <PageWidgetsZone
                className="flex flex-col gap-4"
                id={FORUM_NEW_TOPIC_ZONE_IDS.header}
              />

              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <ComposerFrame
                  description={
                    user ? t("new.posting_as", { name: user.name }) : undefined
                  }
                  icon={PencilLineIcon}
                  panelClassName="gap-6 p-4 sm:p-6"
                  title={t("new.frames.topic")}
                >
                  <TitleWithSimilar forums={forums}>
                    {fields.title}
                  </TitleWithSimilar>
                  {fields.body}
                </ComposerFrame>

                <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20">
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
                  <NewTopicReadyFrame />
                  <PageWidgetsZone
                    className="flex flex-col gap-4"
                    id={FORUM_NEW_TOPIC_ZONE_IDS.sidebarBottom}
                  />
                </aside>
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
