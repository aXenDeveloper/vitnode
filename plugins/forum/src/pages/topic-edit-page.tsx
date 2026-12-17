import type { ContentApprovalState } from "@vitnode/core/content";
import type { PluginRoutePageProps } from "@vitnode/core/routing";

import { useQueryClient } from "@tanstack/react-query";
import {
  AutoForm,
  type AutoFormOnSubmit,
  AutoFormSubmitButton,
} from "@vitnode/core/components/form/auto-form";
import { AutoFormEditor } from "@vitnode/core/components/form/fields/editor";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import {
  CONTENT_PUBLIC_WRITE_ISSUE_CODES,
  parseContentPublicWriteRejection,
  zodRichTextDocument,
} from "@vitnode/core/content";
import { useContentPublicWrite } from "@vitnode/core/tanstack/content";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { defineRoute } from "@vitnode/core/tanstack/plugin-routes";
import {
  ArrowLeftIcon,
  ClockIcon,
  FolderTreeIcon,
  HourglassIcon,
  LogInIcon,
  PenLineIcon,
  SaveIcon,
  SearchXIcon,
  ShieldAlertIcon,
  XCircleIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { z } from "zod";

import { manifest } from "@/manifest.gen";

import type { Forum } from "./forum-data";
import type { TopicFormValues } from "./topic-form";

import { forumColor } from "./forum-cover";
import {
  FORUM_HREF,
  FORUM_PENDING_HREF,
  loginHref,
  topicEditHref,
  topicHref,
} from "./forum-links";
import { forumsQueryOptions, invalidateForumTopics } from "./forum-queries";
import { forumPageCrumbs, RefusedState } from "./forum-ui";
import {
  isBodyReady,
  isTitleReady,
  PreviewDialog,
  ReadyFrame,
  TitleField,
  useDraft,
} from "./topic-composer";
import { ComposerFrame } from "./topic-composer-ui";
import {
  createTopicFormSchema,
  TOPIC_FORM_FIELDS,
  type TopicFormSchema,
} from "./topic-form";
import { ForumCard } from "./topic-rail";

const zodProposedValues = z
  .object({
    body: zodRichTextDocument.optional(),
    title: z.string().optional(),
  })
  .catch({});

// Answers only for the author and moderators, drafts and hidden topics included.
const fetchEditableTopic = async (id: number) =>
  await fetcher({
    plugin: manifest.id,
    method: "get",
    module: "content/topics",
    path: "/{id}/edit",
    args: { params: { id } },
  });

const loadEditableTopic = async (param: string) => {
  const id = Number(param);
  if (!Number.isSafeInteger(id) || id < 1) {
    return { state: "notFound" as const };
  }

  const res = await fetchEditableTopic(id);

  if (res.status === 200) {
    return { record: await res.json(), state: "ready" as const };
  }
  if (res.status === 401) return { id, state: "unauthenticated" as const };
  if (res.status === 403) {
    const rejection = parseContentPublicWriteRejection(
      await res.json().catch(() => null),
    );
    const windowClosed = rejection?.issues.some(
      issue => issue.code === CONTENT_PUBLIC_WRITE_ISSUE_CODES.editWindowClosed,
    );

    return {
      state: windowClosed ? ("windowClosed" as const) : ("forbidden" as const),
    };
  }
  if (res.status === 404) return { state: "notFound" as const };

  throw new Error(`Loading topic ${id} for editing failed.`);
};

type TopicEditData = Awaited<ReturnType<typeof loadEditableTopic>>;

type EditableTopic = Extract<TopicEditData, { state: "ready" }>["record"];

interface TopicEditPageData {
  forums: Forum[];
  topic: TopicEditData;
}

/** The forums from the top level down to `id`; empty when it is unknown. */
const forumTrail = (forums: Forum[], id: number): Forum[] => {
  const byId = new Map(forums.map(forum => [forum.id, forum]));
  const trail: Forum[] = [];
  const seen = new Set<number>();
  let parentId: null | number = id;
  while (parentId !== null && !seen.has(parentId)) {
    const forum = byId.get(parentId);
    if (!forum) break;
    seen.add(parentId);
    trail.unshift(forum);
    parentId = forum.parentId;
  }

  return trail;
};

const TopicEditBreadcrumb = () => {
  const t = useTranslations("@vitnode/forum.topics.edit");

  return <span>{t("title")}</span>;
};

export const route = defineRoute<TopicEditPageData>({
  load: async ({ context, params }) => {
    const [topic, forums] = await Promise.all([
      loadEditableTopic(params.id),
      // Only for the forum card and the preview's forum: a failure hides them.
      context.queryClient
        .query(forumsQueryOptions(context.locale))
        .catch((): Forum[] => []),
    ]);

    return { forums, topic };
  },

  head: ({ t }) => ({
    description: t("@vitnode/forum.topics.edit.desc"),
    robots: "noindex, nofollow",
    title: t("@vitnode/forum.topics.edit.title"),
  }),

  breadcrumb: forumPageCrumbs(TopicEditBreadcrumb),
});

const formValuesOf = (record: EditableTopic): TopicFormValues => {
  const { approval } = record;
  const proposed =
    approval?.status === "pending" && approval.kind === "edit"
      ? zodProposedValues.parse(approval.values ?? {})
      : {};

  return {
    body: proposed.body ?? record.values.body,
    title: proposed.title ?? record.values.title,
  };
};

/** Reads only the server's `approval`: neither the URL nor a draft status adds a notice. */
const ApprovalNotice = ({
  approval,
}: {
  /** Only what the notice reads, so the edit route's JSON answer fits as is. */
  approval: null | Pick<ContentApprovalState, "kind" | "reason" | "status">;
}) => {
  const t = useTranslations("@vitnode/forum.topics.approval");

  if (approval?.status === "rejected") {
    return (
      <Alert icon={<XCircleIcon />} variant="destructive">
        <AlertTitle>{t("rejected.title")}</AlertTitle>
        <AlertDescription>
          {approval.reason
            ? t("rejected.reason", { reason: approval.reason })
            : t("rejected.desc")}
        </AlertDescription>
      </Alert>
    );
  }

  if (approval?.status === "pending" && approval.kind === "edit") {
    return (
      <Alert icon={<HourglassIcon />} variant="info">
        <AlertTitle>{t("pending_edit.title")}</AlertTitle>
        <AlertDescription>{t("pending_edit.desc")}</AlertDescription>
      </Alert>
    );
  }

  if (approval?.status === "pending" && approval.kind === "create") {
    return (
      <Alert icon={<HourglassIcon />} variant="info">
        <AlertTitle>{t("pending_create.title")}</AlertTitle>
        <AlertDescription>
          {t("pending_create.desc")}{" "}
          <HrefLink className="font-medium underline" href={FORUM_PENDING_HREF}>
            {t("pending_create.link")}
          </HrefLink>
        </AlertDescription>
      </Alert>
    );
  }

  return null;
};

const EditReadyFrame = () => {
  const t = useTranslations("@vitnode/forum.topics");
  const { body, title } = useDraft();

  return (
    <ReadyFrame
      rows={[
        { id: "title", label: t("new.checks.title"), ok: isTitleReady(title) },
        { id: "body", label: t("new.checks.body"), ok: isBodyReady(body) },
      ]}
      title={t("edit.frames.ready")}
    />
  );
};

/**
 * The topic in the main frame like the create page's, with the forum it is
 * in and a checklist in the side column. The forum is shown, not chosen here.
 */
const TopicEditForm = ({
  forums,
  record,
}: {
  forums: Forum[];
  record: EditableTopic;
}) => {
  const t = useTranslations("@vitnode/forum.topics");
  const tForm = useTranslations("@vitnode/forum.topics.form");
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState({
    approval: record.approval,
    slug: record.slug,
    status: record.status,
  });
  // The form's defaults follow every save: AutoForm resets an untouched form
  // to whatever `defaultValues` it renders with.
  const [defaults, setDefaults] = useState(() => formValuesOf(record));
  const write = useContentPublicWrite({
    fields: TOPIC_FORM_FIELDS,
    latestVersion: async () => {
      const res = await fetchEditableTopic(record.id);

      return res.status === 200 ? (await res.json()).version : null;
    },
    uniqueField: "title",
    version: record.version,
  });

  const onSubmit: AutoFormOnSubmit<TopicFormSchema> = async (values, form) => {
    const updated = await write.submit(
      form,
      async expectedVersion =>
        await fetcher({
          plugin: manifest.id,
          method: "patch",
          module: "content/topics",
          path: "/{id}",
          args: {
            params: { id: record.id },
            body: { values, expectedVersion },
          },
        }),
    );
    if (!updated) return;

    setCurrent({
      approval: updated.approval,
      slug: updated.slug,
      status: updated.status,
    });
    setDefaults(values);
    form.reset(values);
    await invalidateForumTopics(queryClient);

    if (updated.approval?.status === "pending") {
      toast.info(t("edit.pending.title"), {
        description: t("edit.pending.desc"),
      });
    } else {
      toast.success(t("edit.success.title"), {
        description: t("edit.success.desc", { title: values.title }),
      });
    }
  };

  const forumId = record.values.forum;
  const trail = forumTrail(forums, forumId);
  const forum = trail.at(-1);
  const published = current.slug !== null && current.status === "published";

  return (
    <div className="container mx-auto flex max-w-6xl flex-col px-4 py-8 md:py-10">
      <AutoForm
        fields={[
          { id: "title", component: props => <TitleField {...props} /> },
          {
            id: "body",
            component: props => (
              <AutoFormEditor
                {...props}
                className="[&_.tiptap]:min-h-72"
                description={tForm("body.desc")}
                disableScroll
                format="json"
                label={tForm("body.label")}
              />
            ),
          },
        ]}
        formSchema={createTopicFormSchema(tForm, defaults)}
        layout={fields => (
          <div className="flex flex-col gap-6">
            <header className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex min-w-0 flex-col gap-1.5">
                <HrefLink
                  className="text-muted-foreground hover:text-foreground relative flex w-fit items-center gap-1.5 text-sm underline-offset-4 transition-colors duration-150 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3"
                  href={
                    published && current.slug !== null
                      ? topicHref(current.slug)
                      : FORUM_HREF
                  }
                >
                  <ArrowLeftIcon aria-hidden="true" className="size-4" />
                  {published ? t("edit.back") : t("new.back")}
                </HrefLink>
                <h1 className="text-foreground text-3xl font-semibold tracking-tight text-balance">
                  {t("edit.title")}
                </h1>
                <p className="text-muted-foreground leading-relaxed text-pretty">
                  {t("edit.desc")}
                </p>
              </div>
              <div className="flex w-full items-center gap-2 max-sm:*:flex-1 sm:w-auto">
                <PreviewDialog forumId={forumId} forums={forums} />
                <AutoFormSubmitButton>
                  <SaveIcon aria-hidden="true" />
                  {t("edit.submit")}
                </AutoFormSubmitButton>
              </div>
            </header>

            <ApprovalNotice approval={current.approval} />

            {write.conflict}

            <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <ComposerFrame
                icon={PenLineIcon}
                panelClassName="gap-6 p-4 sm:p-6"
                title={t("new.frames.topic")}
              >
                {fields.title}
                {fields.body}
              </ComposerFrame>

              <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20">
                {forum ? (
                  <ComposerFrame
                    icon={FolderTreeIcon}
                    title={t("edit.frames.forum")}
                  >
                    <ForumCard
                      color={forumColor(forum)}
                      forumMetadata={forum.metadata}
                      trail={trail}
                    />
                  </ComposerFrame>
                ) : null}
                <EditReadyFrame />
              </aside>
            </div>
          </div>
        )}
        onKeyDown={event => {
          // The editor saves on Mod+Enter itself and marks the key handled.
          if (event.defaultPrevented) return;
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.requestSubmit();
          }
        }}
        onSubmit={onSubmit}
      />
    </div>
  );
};

const TopicEditPage = ({
  loaderData: { forums, topic: loaderData },
  params,
}: PluginRoutePageProps<TopicEditPageData>) => {
  const t = useTranslations("@vitnode/forum.topics");

  if (loaderData.state === "unauthenticated") {
    return (
      <RefusedState
        action={
          <HrefLink
            className={buttonVariants()}
            href={loginHref(topicEditHref(loaderData.id))}
          >
            {t("state.unauthenticated.action")}
          </HrefLink>
        }
        description={t("state.unauthenticated.desc")}
        icon={<LogInIcon aria-hidden="true" />}
        title={t("state.unauthenticated.title")}
      />
    );
  }

  if (loaderData.state !== "ready") {
    const key =
      loaderData.state === "forbidden"
        ? "forbidden"
        : loaderData.state === "windowClosed"
          ? "window_closed"
          : "not_found";

    return (
      <RefusedState
        action={
          <HrefLink
            className={buttonVariants({ variant: "outline" })}
            href={FORUM_HREF}
          >
            {t("state.back")}
          </HrefLink>
        }
        description={t(`state.${key}.desc`)}
        icon={
          key === "forbidden" ? (
            <ShieldAlertIcon aria-hidden="true" />
          ) : key === "window_closed" ? (
            <ClockIcon aria-hidden="true" />
          ) : (
            <SearchXIcon aria-hidden="true" />
          )
        }
        title={t(`state.${key}.title`)}
      />
    );
  }

  return (
    <TopicEditForm forums={forums} key={params.id} record={loaderData.record} />
  );
};

export default TopicEditPage;
