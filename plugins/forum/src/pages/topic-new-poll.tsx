import { ChartBarHorizontalIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { MotionFeatures } from "@vitnode/core/components/motion-features";
import { Alert, AlertDescription } from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import React from "react";
import { useTranslations } from "use-intl";

import {
  effectivePollResults,
  type ForumPollSettings,
  forumPollSettingsOf,
} from "@/polls/forum-settings";

import type { Forum } from "./forum-data";
import type { PollDraft, PollDraftErrors } from "./poll/poll-draft";

import { emptyPollDraft } from "./poll/poll-draft";
import { PollEditorPending } from "./poll/poll-editor-pending";
import { useSwapFocus } from "./poll/use-swap-focus";
import { useDraft } from "./topic-composer";
import { ComposerFrame } from "./topic-composer-ui";

// The poll editor loads only once a member adds a poll.
const PollEditor = React.lazy(async () => ({
  default: (await import("./poll/poll-editor")).PollEditor,
}));
const PollPreview = React.lazy(async () => ({
  default: (await import("./poll/poll-preview")).PollPreview,
}));

/** The picked forum's poll settings; a forum not in the list gets the defaults. */
export const pollSettingsOfForum = (
  forums: readonly Forum[],
  forumId: string | undefined,
): ForumPollSettings =>
  forumPollSettingsOf(
    forums.find(forum => String(forum.id) === forumId)?.metadata,
  );

/**
 * The poll part of the composer, following the forum picked above: **Add
 * poll** only where the forum takes polls, **Always** only where it shows
 * results before voting. A poll drafted before switching to a forum without
 * polls stays, with a note, until it is removed or the forum changes back.
 */
export const NewTopicPollSection = ({
  canCreate,
  errors,
  forums,
  frameRef,
  onChange,
  onRemove,
  poll,
}: {
  canCreate: boolean;
  errors: PollDraftErrors;
  forums: readonly Forum[];
  frameRef: React.RefObject<HTMLDivElement | null>;
  onChange: (next: PollDraft) => void;
  onRemove: () => void;
  poll: null | PollDraft;
}) => {
  const tPoll = useTranslations("@vitnode/forum.polls");
  const settings = pollSettingsOfForum(forums, useDraft().forum);

  const reduced = useReducedMotion();
  const swapFocus = useSwapFocus();
  if (!poll && (!canCreate || !settings.polls)) return null;

  return (
    <MotionFeatures>
      <AnimatePresence initial={false} mode="wait">
        {!poll ? (
          <Button
            className="self-start"
            key="add"
            onClick={() => {
              swapFocus.request();
              onChange(emptyPollDraft());
            }}
            ref={swapFocus.ref}
            type="button"
            variant="outline"
          >
            <ChartBarHorizontalIcon aria-hidden weight="duotone" />
            {tPoll("composer.add")}
          </Button>
        ) : (
          <m.div
            // Opens from the button's height and pushes the form below down; a
            // transform would overlap it.
            // react-doctor-disable-next-line react-doctor/no-layout-property-animation
            animate={{ height: "auto", opacity: 1 }}
            className="scroll-mt-24 overflow-clip p-px"
            exit={
              reduced
                ? { opacity: 0 }
                : {
                    height: 36,
                    opacity: 0,
                    transition: { duration: 0.16, ease: "easeInOut" },
                  }
            }
            initial={reduced ? { opacity: 0 } : { height: 36, opacity: 0 }}
            key="poll"
            ref={frameRef}
            transition={{ duration: 0.23, ease: [0.23, 1, 0.32, 1] }}
          >
            <ComposerFrame
              action={
                <Button
                  onClick={() => {
                    // Only when Add poll takes this button's place now.
                    if (canCreate && settings.polls) swapFocus.request();
                    onRemove();
                  }}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  <TrashIcon aria-hidden weight="duotone" />
                  {tPoll("composer.remove")}
                </Button>
              }
              icon={ChartBarHorizontalIcon}
              panelClassName="gap-6 p-4 sm:p-6"
              title={tPoll("composer.title")}
            >
              {settings.polls ? null : (
                <Alert role="alert" variant="warning">
                  <AlertDescription>
                    {tPoll("composer.forum_off")}
                  </AlertDescription>
                </Alert>
              )}
              <React.Suspense
                fallback={<PollEditorPending count={poll.options.length} />}
              >
                <PollEditor
                  allowResultsBeforeVote={settings.resultsBeforeVote}
                  questionsMax={settings.questionsMax}
                  optionsMax={settings.optionsMax}
                  errors={errors}
                  onChange={onChange}
                  questionRef={swapFocus.ref}
                  value={{
                    ...poll,
                    results: effectivePollResults(poll.results, settings),
                  }}
                />
              </React.Suspense>
            </ComposerFrame>
          </m.div>
        )}
      </AnimatePresence>
    </MotionFeatures>
  );
};

export const NewTopicPollPreview = ({
  poll,
  forums,
}: {
  forums: readonly Forum[];
  poll: PollDraft;
}) => {
  const settings = pollSettingsOfForum(forums, useDraft().forum);
  return (
    <PollPreview
      draft={{ ...poll, results: effectivePollResults(poll.results, settings) }}
    />
  );
};
