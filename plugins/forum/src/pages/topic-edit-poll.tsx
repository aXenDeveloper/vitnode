import {
  ArrowCounterClockwiseIcon,
  ChartBarHorizontalIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { useSessionQuery } from "@vitnode/core/tanstack/auth";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React, { useState } from "react";
import { useTranslations } from "use-intl";

import type { ForumPollState } from "@/polls/read-contract";

import { manifest } from "@/manifest.gen";
import { readForumPollError, zodForumPollEditResult } from "@/polls/contract";
import {
  effectivePollResults,
  type ForumPollSettings,
} from "@/polls/forum-settings";

import type { PollDraft, PollDraftErrors } from "./poll/poll-draft";

import {
  draftFromPoll,
  emptyPollDraft,
  pollErrorKeyOf,
  pollErrorsOfRejection,
  pollInputOf,
  validatePollDraft,
} from "./poll/poll-draft";
import { PollEditorPending } from "./poll/poll-editor-pending";
import { forumPollKeys, pollViewerQueryOptions } from "./poll/poll-queries";
import { useSwapFocus } from "./poll/use-swap-focus";
import { ComposerFrame } from "./topic-composer-ui";

// The editor loads only for a poll that can still be edited.
const PollEditor = React.lazy(async () => ({
  default: (await import("./poll/poll-editor")).PollEditor,
}));
const TopicPoll = React.lazy(async () => await import("./poll/topic-poll"));

/** What saving the poll with the topic did. */
export type TopicEditPollOutcome =
  | "failed"
  | "none"
  | "proposed"
  | "removed"
  | "saved";

// A deadline turned on but not filled in yet is a change too, so it is checked.
const sameInput = (a: PollDraft, b: PollDraft) =>
  a.hasDeadline === b.hasDeadline &&
  JSON.stringify(pollInputOf(a)) === JSON.stringify(pollInputOf(b));

type SwapFocus = ReturnType<typeof useSwapFocus>;

/** The removed poll's place until the topic is saved, with a way back. */
const RemovedPoll = ({
  onUndo,
  undoRef,
}: {
  onUndo: () => void;
  undoRef: SwapFocus["ref"];
}) => {
  const t = useTranslations("@vitnode/forum.polls.edit_form");

  return (
    <Alert variant="warning">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <AlertDescription className="min-w-0 flex-1 basis-64">
          {t("removed")}
        </AlertDescription>
        <Button
          onClick={onUndo}
          ref={undoRef}
          size="sm"
          type="button"
          variant="outline"
        >
          <ArrowCounterClockwiseIcon aria-hidden />
          {t("undo")}
        </Button>
      </div>
    </Alert>
  );
};

/** The editor of a poll nobody voted in yet. */
const EditablePoll = ({
  draft,
  errors,
  frameRef,
  held,
  onChange,
  onRemove,
  removeRef,
  settings,
}: {
  draft: PollDraft;
  errors: PollDraftErrors;
  frameRef: React.Ref<HTMLDivElement>;
  /** Hidden from readers until its deadline is corrected. */
  held: boolean;
  onChange: (next: PollDraft) => void;
  onRemove: () => void;
  removeRef: SwapFocus["ref"];
  settings: ForumPollSettings;
}) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <div className="flex scroll-mt-24 flex-col gap-4" ref={frameRef}>
      {held ? (
        <Alert variant="warning">
          <AlertTitle>{t("manage.held.title")}</AlertTitle>
          <AlertDescription>{t("manage.held.desc")}</AlertDescription>
        </Alert>
      ) : null}
      <ComposerFrame
        action={
          <Button
            onClick={onRemove}
            ref={removeRef}
            size="sm"
            type="button"
            variant="ghost"
          >
            <TrashIcon aria-hidden weight="duotone" />
            {t("composer.remove")}
          </Button>
        }
        description={t("edit_form.desc")}
        icon={ChartBarHorizontalIcon}
        panelClassName="gap-6 p-4 sm:p-6"
        title={t("composer.title")}
      >
        <React.Suspense
          fallback={<PollEditorPending count={draft.options.length} />}
        >
          <PollEditor
            allowResultsBeforeVote={settings.resultsBeforeVote}
            questionsMax={settings.questionsMax}
            optionsMax={settings.optionsMax}
            errors={errors}
            onChange={onChange}
            value={{
              ...draft,
              results: effectivePollResults(draft.results, settings),
            }}
          />
        </React.Suspense>
      </ComposerFrame>
    </div>
  );
};

/** An edited poll and the version it was read at; `0` is a poll the topic does not have yet. */
interface PollEdit {
  draft: PollDraft;
  version: number;
}

/** The poll that can still be edited, its draft on screen, and whether saving the topic has to save it. */
const pollEditOf = ({
  edited,
  mayCreate,
  removed,
  state,
}: {
  edited: null | PollEdit;
  mayCreate: boolean;
  removed: boolean;
  state: ForumPollState | null | undefined;
}) => {
  const canAdd = mayCreate && state?.poll === null;
  if (canAdd && edited?.version === 0) {
    return { canAdd, changed: true, draft: edited.draft, poll: null };
  }
  if (!state?.poll || !state.viewer?.canEdit || state.poll.locked) {
    return { canAdd, changed: false, draft: null, poll: null };
  }
  const { poll } = state;
  const base = draftFromPoll(poll);
  // A newer poll replaces a stale draft.
  const draft = edited?.version === poll.version ? edited.draft : base;

  return { canAdd, changed: removed || !sameInput(draft, base), draft, poll };
};

/**
 * The topic's poll in its edit form. Before the first vote the author or a
 * moderator edits or removes it with the rest of the topic, and **Save
 * changes** saves both; once someone voted it is the live poll, which can
 * still be closed. A draft at version zero attaches a poll to an existing topic.
 */
export const useTopicEditPoll = ({
  settings,
  topicId,
}: {
  /** The topic's forum's poll settings. */
  settings: ForumPollSettings;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  const queryClient = useQueryClient();
  const userId = useSessionQuery().data?.user?.id ?? null;
  const viewerOptions = pollViewerQueryOptions(topicId, userId);
  const { data: state } = useQuery(viewerOptions);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const [edited, setEdited] = useState<null | PollEdit>(null);
  const [removed, setRemoved] = useState(false);
  const swapFocus = useSwapFocus();
  const [errors, setErrors] = useState<PollDraftErrors>({});
  const { canAdd, changed, draft, poll } = pollEditOf({
    edited,
    mayCreate: settings.polls && userId !== null,
    removed,
    state,
  });

  /** Checks the draft before anything is saved; marks the fields and scrolls to them. */
  const validate = (): boolean => {
    if (removed || !draft || !changed) return true;
    const problems = validatePollDraft(draft);
    setErrors(problems);
    if (Object.keys(problems).length === 0) return true;
    frameRef.current?.scrollIntoView({ block: "start" });

    return false;
  };

  const refresh = async (next: ForumPollState | null) => {
    queryClient.setQueryData(viewerOptions.queryKey, next);
    await queryClient.invalidateQueries({
      queryKey: forumPollKeys.descriptor(topicId),
    });
  };

  const reload = async () => {
    await queryClient.invalidateQueries({ queryKey: viewerOptions.queryKey });
  };

  const saveChange = async (): Promise<TopicEditPollOutcome> => {
    if (!draft || !changed) return "none";

    if (removed) {
      const res = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "delete",
        path: "/topics/{id}/poll",
        args: { params: { id: topicId } },
      });
      if (res.status === 204) {
        setRemoved(false);
        await refresh(null);

        return "removed";
      }
      const error = await readForumPollError(res);
      if (res.status === 409) await reload();
      setErrors({ poll: error?.code ?? "unknown" });

      return "failed";
    }

    const res = await fetcher({
      plugin: manifest.id,
      module: "forum",
      method: "patch",
      path: "/topics/{id}/poll",
      args: {
        params: { id: topicId },
        body: {
          expectedVersion: poll?.version ?? 0,
          poll: pollInputOf({
            ...draft,
            results: effectivePollResults(draft.results, settings),
          }),
        },
      },
    });
    if (res.status === 200) {
      const next = zodForumPollEditResult.parse(await res.json());
      setEdited(null);
      setErrors({});
      await refresh({ poll: next.poll, viewer: next.viewer });

      return next.proposed ? "proposed" : "saved";
    }
    const rejected = await pollErrorsOfRejection(res);
    // The line above reads a clone, so it has to run before this one consumes
    // the body.
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const error = await readForumPollError(res);
    if (res.status === 409) {
      // Someone changed it or voted meanwhile: show theirs, keep nothing stale.
      setEdited(null);
      await reload();
    }
    setErrors(
      error
        ? { [pollErrorKeyOf(error.field)]: error.code }
        : Object.keys(rejected).length > 0
          ? rejected
          : { poll: "unknown" },
    );
    frameRef.current?.scrollIntoView({ block: "start" });

    return "failed";
  };

  /** Saves the poll's change, after the topic itself saved. Never rejects. */
  const save = async (): Promise<TopicEditPollOutcome> => {
    try {
      return await saveChange();
    } catch {
      setErrors({ poll: "unknown" });

      return "failed";
    }
  };

  let section: React.ReactNode;
  if (draft && removed) {
    section = (
      <RemovedPoll
        onUndo={() => {
          swapFocus.request();
          setRemoved(false);
        }}
        undoRef={swapFocus.ref}
      />
    );
  } else if (draft) {
    section = (
      <EditablePoll
        draft={draft}
        errors={errors}
        frameRef={frameRef}
        held={!!state?.viewer?.held}
        onChange={next => {
          setEdited({ draft: next, version: poll?.version ?? 0 });
          if (Object.keys(errors).length) setErrors({});
        }}
        onRemove={() => {
          swapFocus.request();
          if (poll) setRemoved(true);
          else setEdited(null);
          setErrors({});
        }}
        removeRef={swapFocus.ref}
        settings={settings}
      />
    );
  } else if (canAdd) {
    section = (
      <Button
        onClick={() => {
          setEdited({ draft: emptyPollDraft(), version: 0 });
          setRemoved(false);
        }}
        type="button"
        variant="outline"
      >
        <ChartBarHorizontalIcon aria-hidden weight="duotone" />
        {t("composer.add")}
      </Button>
    );
  } else {
    section = (
      <React.Suspense fallback={null}>
        <TopicPoll
          allowResultsBeforeVote={settings.resultsBeforeVote}
          initial={null}
          topicId={topicId}
        />
      </React.Suspense>
    );
  }

  return { changed, save, section, validate };
};
