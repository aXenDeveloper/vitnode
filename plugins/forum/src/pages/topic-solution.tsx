import type { ContentCommentRenderState } from "@vitnode/core/tanstack/comments";

import {
  ArrowDownIcon,
  CheckCircleIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AuthorAttribution } from "@vitnode/core/components/author-attribution";
import { ConfirmActionAlertDialog } from "@vitnode/core/components/confirm-action/confirm-action-alert-dialog";
import { IgnoredContent } from "@vitnode/core/components/ignored-content";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Badge } from "@vitnode/core/components/ui/badge";
import { Button } from "@vitnode/core/components/ui/button";
import { UserFormat } from "@vitnode/core/components/user-format";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { cn } from "cn";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import type { TopicSolutionControls } from "./topic-solution-data";

import { FoldReveal } from "./fold-reveal";
import { commentAnchorId } from "./forum-links";
import { PersonName, TimeAgo } from "./forum-ui";
import {
  invalidateTopicSolution,
  saveTopicSolution,
  topicSolutionControlsQueryOptions,
  topicSolutionQueryOptions,
} from "./topic-solution-data";

/** The element id of the answer summary's heading. */
const SUMMARY_TITLE_ID = "topic-solution-title";

/**
 * Follows a link to a reply or the chosen answer without the browser's
 * own jump to the anchor: a new hash goes through the router without
 * scrolling, and the comments section glides the answer into view (loading
 * more replies when needed) and focuses it. The same hash again would change
 * nothing, so then the answer glides into view here.
 */
export const useFollowComment = () => {
  const navigate = useNavigate();

  return (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    const id = event.currentTarget.hash.slice(1);
    if (window.location.hash.slice(1) !== id) {
      void navigate({
        hash: id,
        hashScrollIntoView: false,
        params: true,
        replace: true,
        resetScroll: false,
        search: true,
        to: ".",
      });

      return;
    }
    const target = document.getElementById(id);
    if (!target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    target.scrollIntoView({
      behavior: reduce.matches ? "auto" : "smooth",
      block: "center",
    });
    target.focus({ preventScroll: true });
  };
};

/**
 * The answer as the page last showed it: the current one, or - while its
 * block folds away after a removal - the one before, so the block keeps its
 * content until it is closed.
 */
const useShownSolution = (topicId: number) => {
  const { data } = useQuery(topicSolutionQueryOptions(topicId));
  const solution = data?.solution ?? null;
  const [last, setLast] = React.useState(solution);
  if (solution && solution !== last) setLast(solution);

  return { open: solution !== null, shown: solution ?? last };
};

/**
 * The answer, summed up at the bottom of the topic's post: who answered and
 * when, a short excerpt and **View full answer**, which leads to the answer
 * in its place in the replies. Nothing while the topic has no public answer. An
 * excerpt by someone the reader blocks folds away like their reply does.
 */
export const TopicSolutionSummary = ({ topicId }: { topicId: number }) => {
  const t = useTranslations("@vitnode/forum.topics.solution");
  const followAnswer = useFollowComment();
  const { open, shown: solution } = useShownSolution(topicId);

  return (
    <FoldReveal className="pt-6" open={open}>
      {solution ? (
        <section
          aria-labelledby={SUMMARY_TITLE_ID}
          className="border-success/30 bg-success/5 flex flex-col gap-3 rounded-lg border p-4"
        >
          <header className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <CheckCircleIcon
              aria-hidden="true"
              className="text-success size-6 shrink-0"
              weight="duotone"
            />
            <h2
              className="text-success min-w-0 text-sm font-semibold text-balance"
              id={SUMMARY_TITLE_ID}
            >
              {t.rich("answered_by", {
                name: () => (
                  <PersonName
                    attribution={solution.authorAttribution}
                    person={solution.author}
                  />
                ),
              })}
            </h2>
            {solution.publishedAt ? (
              <span className="text-muted-foreground text-sm">
                <TimeAgo date={solution.publishedAt} />
              </span>
            ) : null}
          </header>

          <IgnoredContent
            authorId={solution.author?.id}
            className="rounded-lg border border-dashed px-4"
          >
            <p className="text-foreground line-clamp-3 leading-relaxed text-pretty break-words">
              {solution.excerpt}
            </p>
          </IgnoredContent>

          <a
            className="text-primary relative inline-flex w-fit items-center gap-1 text-sm font-medium underline-offset-4 hover:underline pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-3"
            href={`#${commentAnchorId(solution.slug)}`}
            onClick={followAnswer}
          >
            {t("view")}
            <ArrowDownIcon aria-hidden="true" />
          </a>
        </section>
      ) : null}
    </FoldReveal>
  );
};

/**
 * **Answered by …** under the topic's title, a pill that scrolls to the
 * answer in its place in the replies. Nothing while the topic has no public
 * answer.
 */
export const TopicSolutionBadge = ({ topicId }: { topicId: number }) => {
  const t = useTranslations("@vitnode/forum.topics.solution");
  const followAnswer = useFollowComment();
  const { open, shown: solution } = useShownSolution(topicId);

  // A little room around the pill inside the folding part, so its focus ring
  // is not clipped; the outer margin takes the same room back.
  return (
    <FoldReveal
      className="px-1 pt-4 pb-1"
      open={open}
      outerClassName="-mx-1 -mb-1"
    >
      {solution ? (
        <a
          className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 inline-flex w-fit max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors duration-150 ease-out outline-none focus-visible:ring-3 pointer-coarse:min-h-11"
          href={`#${commentAnchorId(solution.slug)}`}
          onClick={followAnswer}
        >
          <CheckCircleIcon
            aria-hidden="true"
            className="text-success size-5 shrink-0"
            weight="duotone"
          />
          <span className="min-w-0 truncate">
            {t.rich("answered_by", {
              // The pill is the link, so the name is plain text, not a profile link.
              name: () =>
                solution.author ? (
                  <UserFormat format user={solution.author} />
                ) : solution.authorAttribution ? (
                  <AuthorAttribution attribution={solution.authorAttribution} />
                ) : (
                  t("deleted_author")
                ),
            })}
          </span>
        </a>
      ) : null}
    </FoldReveal>
  );
};

/**
 * Tells a closed topic's starter that only a moderator can change its answer
 * now, where they would look for the **Mark as answer** buttons. Nothing for
 * anyone else.
 */
export const TopicSolutionClosedNote = ({
  closed,
  starterId,
  topicId,
}: {
  closed: boolean;
  starterId: null | number;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.solution");
  const { data } = useQuery(topicSolutionQueryOptions(topicId));
  const session = useSessionQuery();
  const userId = session.data?.user?.id ?? null;
  if (!closed || !data?.enabled || userId === null || userId !== starterId) {
    return null;
  }

  return (
    <p className="text-muted-foreground text-sm leading-relaxed">
      {t("closed_note")}
    </p>
  );
};

type SolutionAction = "mark" | "remove";

interface PendingChange {
  action: SolutionAction;
  commentId: number;
}

const ACTION_ICONS = {
  mark: CheckCircleIcon,
  remove: XCircleIcon,
} as const;

/**
 * Opens the room of a reply's answer button when it turns on and closes it
 * when it turns off, so the reactions beside it glide instead of jumping. The
 * button stays clipped while it moves and can show its focus ring once open.
 * No motion on page load. Inert while closed.
 */
const ActionFold = ({
  children,
  open,
}: {
  children: React.ReactNode;
  open: boolean;
}) => {
  // Clipping hides the focus ring, so it stops once the fold has opened.
  const [settled, setSettled] = React.useState(open);

  return (
    <div
      className="group/action -me-2 grid grid-cols-[0fr] transition-[grid-template-columns,margin] duration-200 ease-in-out data-open:me-0 data-open:grid-cols-[1fr] data-open:duration-250 motion-reduce:transition-none"
      data-open={open ? "" : undefined}
      inert={!open}
      onTransitionEnd={event => {
        if (event.target === event.currentTarget) setSettled(open);
      }}
      // React 19 supports `onTransitionStart`.
      // react-doctor-disable-next-line react-doctor/no-unknown-property
      onTransitionStart={event => {
        if (event.target === event.currentTarget) setSettled(false);
      }}
    >
      <div
        className={cn(
          "ease-fluid min-w-0 scale-95 opacity-0 transition-[opacity,scale] duration-150 group-data-open/action:scale-100 group-data-open/action:opacity-100 group-data-open/action:duration-250 motion-reduce:scale-100 motion-reduce:transition-opacity motion-reduce:duration-150 motion-reduce:group-data-open/action:duration-150",
          !(open && settled) && "overflow-hidden",
        )}
      >
        {children}
      </div>
    </div>
  );
};

/**
 * The Forum's additions to the shared comment cards of one topic: the
 * **Answer** badge on the answer, its id for its outline, and the comment's
 * leading button for whoever may change it: **Mark as answer** on every reply
 * while the topic has no answer, then only **Unmark as answer** on the answer.
 * A change by a moderator asks first. Render `dialog` once beside the
 * comments.
 */
export const useSolutionComments = ({
  topicId,
}: {
  topicId: number;
}): {
  actions: (
    record: { id: number },
    state: ContentCommentRenderState,
  ) => React.ReactNode;
  /** The reply shown as the answer, `null` when there is none. */
  answerId: null | number;
  dialog: React.ReactNode;
  meta: (record: { id: number }) => React.ReactNode;
  /** Refreshes the solution after a reply changed, e.g. was hidden. */
  refresh: () => Promise<void>;
} => {
  const t = useTranslations("@vitnode/forum.topics.solution");
  const queryClient = useQueryClient();
  const session = useSessionQuery();
  const userId = session.data?.user?.id ?? null;
  const solution = useQuery(topicSolutionQueryOptions(topicId));
  const controls = useQuery({
    ...topicSolutionControlsQueryOptions(userId ?? 0, topicId),
    enabled: userId !== null && solution.data?.enabled === true,
  });
  const [pending, setPending] = React.useState<null | PendingChange>(null);
  const [busyId, setBusyId] = React.useState<null | number>(null);
  // The answer the reader sees: the public one, or - while a change they
  // made is in flight or just landed - the one their controls report.
  const answerId = controls.data
    ? controls.data.commentId
    : (solution.data?.solution?.commentId ?? null);

  const refresh = React.useCallback(
    async () => await invalidateTopicSolution(queryClient, topicId),
    [queryClient, topicId],
  );

  const apply = async (
    change: PendingChange,
    current: TopicSolutionControls,
  ): Promise<void> => {
    setBusyId(change.commentId);
    try {
      const outcome = await saveTopicSolution(
        topicId,
        change.action === "remove" ? null : change.commentId,
        current.version,
      );
      if (outcome.kind === "error") {
        toast.error(t("errors.title"), {
          description:
            outcome.status === 422
              ? t("errors.ineligible")
              : outcome.status === 403
                ? t("errors.forbidden")
                : t("errors.unknown"),
        });
        await refresh();

        return;
      }
      if (userId !== null) {
        queryClient.setQueryData(
          topicSolutionControlsQueryOptions(userId, topicId).queryKey,
          outcome.controls,
        );
      }
      await refresh();
      if (outcome.kind === "conflict") {
        toast.warning(t("conflict.title"), {
          description: t("conflict.desc"),
        });

        return;
      }
      toast.success(t(`done.${change.action}.title`), {
        description: t(`done.${change.action}.desc`),
      });
    } catch {
      toast.error(t("errors.title"), { description: t("errors.unknown") });
    } finally {
      setBusyId(null);
    }
  };

  const request = (change: PendingChange) => {
    const current = controls.data;
    if (!current) return;
    // A moderator overrides the starter, so they confirm first; a starter's
    // own choice or unmarking does not ask.
    if (current.moderator) {
      setPending(change);

      return;
    }
    void apply(change, current);
  };

  const meta = (record: { id: number }) =>
    record.id === answerId ? (
      <Badge variant="success">
        <CheckCircleIcon
          aria-hidden="true"
          data-icon="inline-start"
          weight="duotone"
        />
        {t("badge")}
      </Badge>
    ) : null;

  const actions = (
    record: { id: number },
    { hidden }: ContentCommentRenderState,
  ) => {
    if (!controls.data?.canManage) return null;
    const isAnswer = record.id === answerId;
    // A hidden reply cannot become the answer; it can still stop being one.
    if (hidden && !isAnswer) return null;
    const action: SolutionAction = isAnswer ? "remove" : "mark";
    const Icon = ACTION_ICONS[action];
    const busy = busyId !== null;

    // A labelled button at the start of the row, so the starter finds it
    // without hovering icons: a green **Mark as answer** on every reply while
    // the topic has no answer, then a quieter **Unmark as answer** on the
    // answer alone. To pick another reply, the starter unmarks first.
    return (
      <ActionFold open={isAnswer || answerId === null}>
        <Button
          className={cn(action !== "mark" && "text-muted-foreground")}
          disabled={busy}
          isLoading={busyId === record.id}
          onClick={() => {
            request({ action, commentId: record.id });
          }}
          size="sm"
          variant={action === "mark" ? "success" : "ghost"}
        >
          <ActionSwapIcon value={action}>
            <Icon aria-hidden="true" weight="duotone" />
          </ActionSwapIcon>
          <ActionSwapText value={action}>
            {t(`action.${action}`)}
          </ActionSwapText>
        </Button>
      </ActionFold>
    );
  };

  const confirming = pending?.action ?? "mark";
  const ConfirmIcon = ACTION_ICONS[confirming];
  const dialog = (
    <ConfirmActionAlertDialog
      description={t(`confirm.moderator_desc.${confirming}`)}
      icon={<ConfirmIcon aria-hidden="true" weight="duotone" />}
      onOpenChange={open => {
        if (!open) setPending(null);
      }}
      onSubmit={async ({ onClose }) => {
        const change = pending;
        const current = controls.data;
        if (!change || !current) return;
        await apply(change, current);
        onClose();
      }}
      open={pending !== null}
      submitVariant={confirming === "remove" ? "destructive" : "default"}
      textSubmit={
        <>
          <ConfirmIcon aria-hidden="true" weight="duotone" />
          {t(`action.${confirming}`)}
        </>
      }
      title={t(`confirm.title.${confirming}`)}
    />
  );

  return { actions, answerId, dialog, meta, refresh };
};
