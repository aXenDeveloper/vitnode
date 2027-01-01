import {
  CaretDownIcon,
  CheckIcon,
  EyeSlashIcon,
  GearIcon,
} from "@phosphor-icons/react/ssr";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@vitnode/core/components/ui/alert";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vitnode/core/components/ui/dialog";
import { fetcher } from "@vitnode/core/tanstack/fetcher";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type { ForumPollState, ForumPollViewer } from "@/polls/contract";

import { manifest } from "@/manifest.gen";
import { readForumPollError, zodForumPollEditResult } from "@/polls/contract";

import type { PollDraft, PollDraftErrors } from "./poll-draft";

import { FoldReveal } from "../fold-reveal";
import {
  draftFromPoll,
  pollErrorKeyOf,
  pollErrorsOfRejection,
  pollInputOf,
  validatePollDraft,
} from "./poll-draft";
import { PollEditorPending } from "./poll-editor-pending";
import {
  PollActions,
  ReviewProposalButtons,
  usePollAction,
} from "./poll-manage-actions";
import { invalidateTopicPoll } from "./poll-queries";
import { PollRules } from "./poll-rules";

// Closing and hiding a poll do not need the editor.
const PollEditor = React.lazy(async () => ({
  default: (await import("./poll-editor")).PollEditor,
}));

type OnChange = (next: ForumPollState | null) => void;

/** Edits the poll's settings in a dialog, before anyone voted. */
const EditPollDialog = ({
  allowResultsBeforeVote,
  onChange,
  onOpenChange,
  open,
  state,
  topicId,
}: {
  allowResultsBeforeVote: boolean;
  onChange: OnChange;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  state: ForumPollState;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.polls.manage");
  const tErrors = useTranslations("@vitnode/forum.polls.errors");
  const queryClient = useQueryClient();
  const poll = state.poll;
  // Edits are kept per poll version, so a newer poll replaces a stale draft.
  const [edited, setEdited] = React.useState<null | {
    draft: PollDraft;
    version: number;
  }>(null);
  const [errors, setErrors] = React.useState<PollDraftErrors>({});
  const [saving, setSaving] = React.useState(false);
  if (!poll) return null;
  const draft =
    edited?.version === poll.version ? edited.draft : draftFromPoll(poll);

  const save = async () => {
    const problems = validatePollDraft(draft);
    setErrors(problems);
    if (Object.keys(problems).length > 0) return;
    setSaving(true);
    try {
      const res = await fetcher({
        plugin: manifest.id,
        module: "forum",
        method: "patch",
        path: "/topics/{id}/poll",
        args: {
          params: { id: topicId },
          body: { expectedVersion: poll.version, poll: pollInputOf(draft) },
        },
      });
      if (res.status === 200) {
        const next = zodForumPollEditResult.parse(await res.json());
        onChange({ poll: next.poll, viewer: next.viewer });
        onOpenChange(false);
        toast.success(next.proposed ? t("edit.proposed") : t("edit.saved"), {
          description: next.proposed
            ? t("edit.proposed_desc")
            : t("edit.saved_desc"),
        });

        return;
      }
      const rejected = await pollErrorsOfRejection(res);
      if (Object.keys(rejected).length > 0) {
        setErrors(rejected);

        return;
      }
      const error = await readForumPollError(res);
      if (res.status === 400 && error) {
        setErrors({ [pollErrorKeyOf(error.field)]: error.code });

        return;
      }
      if (res.status === 409) await invalidateTopicPoll(queryClient, topicId);
      toast.error(t("edit.failed"), {
        description: error ? tErrors(error.code) : tErrors("unknown"),
      });
    } catch {
      toast.error(t("edit.failed"), { description: tErrors("unknown") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("edit.title")}</DialogTitle>
          <DialogDescription>{t("edit.desc")}</DialogDescription>
        </DialogHeader>
        <React.Suspense fallback={<PollEditorPending draft={draft} />}>
          <PollEditor
            allowResultsBeforeVote={allowResultsBeforeVote}
            errors={errors}
            onChange={next => {
              setEdited({ draft: next, version: poll.version });
              if (Object.keys(errors).length) setErrors({});
            }}
            value={draft}
          />
        </React.Suspense>
        <DialogFooter>
          <Button
            disabled={saving}
            onClick={() => {
              onOpenChange(false);
            }}
            variant="ghost"
          >
            {t("cancel")}
          </Button>
          <Button
            isLoading={saving}
            onClick={() => {
              void save();
            }}
          >
            <CheckIcon aria-hidden />
            {t("edit.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/** Keep the moderator controls out of the ballot's tab order until requested. */
const ManageDisclosure = ({
  action,
  children,
  suppressed,
}: {
  action?: React.ReactNode;
  children: React.ReactNode;
  suppressed: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.polls.manage");
  const controlsId = React.useId();
  const [expanded, setExpanded] = React.useState(false);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          aria-controls={controlsId}
          aria-expanded={expanded}
          className="group/manage text-muted-foreground -ms-2 gap-2 px-2 pointer-coarse:min-h-11"
          onClick={() => setExpanded(open => !open)}
          size="sm"
          variant="ghost"
        >
          <GearIcon aria-hidden weight="duotone" />
          {t("title")}
          <CaretDownIcon
            aria-hidden
            className="ease-fluid transition-transform duration-200 group-aria-expanded/manage:rotate-180 motion-reduce:transition-none"
          />
        </Button>
        {suppressed ? (
          <span
            className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-sm"
            role="status"
          >
            <EyeSlashIcon
              aria-hidden
              className="size-4 shrink-0"
              weight="duotone"
            />
            <span className="truncate">{t("suppress.hidden")}</span>
          </span>
        ) : null}
        {action}
      </div>
      <div id={controlsId}>
        <FoldReveal className="flex flex-col gap-2 p-1 pt-2" open={expanded}>
          {children}
        </FoldReveal>
      </div>
    </div>
  );
};

/** The choices and rules of a waiting change, as applying it would publish them. */
const ProposedPoll = ({
  proposal,
}: {
  proposal: NonNullable<ForumPollViewer["proposal"]>;
}) => {
  const t = useTranslations("@vitnode/forum.polls.manage.proposal");
  const labelId = React.useId();
  const rules = useTranslations("@vitnode/forum.polls.rules");
  const format = useFormatter();
  // A proposal can repeat a question verbatim and has no saved question IDs.
  const duplicates = new Map<string, number>();
  const questions =
    proposal.additionalQuestions?.map(extra => {
      const signature = JSON.stringify(extra);
      const occurrence = (duplicates.get(signature) ?? 0) + 1;
      duplicates.set(signature, occurrence);
      return { extra, key: `${signature}-${occurrence}` };
    }) ?? [];

  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed">
      {proposal.title ? (
        <p className="font-semibold wrap-anywhere">{proposal.title}</p>
      ) : null}
      {proposal.description ? (
        <p className="wrap-anywhere whitespace-pre-line">
          {proposal.description}
        </p>
      ) : null}
      {proposal.opensAt ? (
        <p>
          {rules("opens", {
            date: format.dateTime(new Date(proposal.opensAt), {
              dateStyle: "medium",
              timeStyle: "short",
            }),
          })}
        </p>
      ) : null}
      {proposal.ranked ? <p>{rules("ranked")}</p> : null}
      {proposal.publicVotes ? <p>{rules("public_votes")}</p> : null}
      {proposal.shuffle ? <p>{rules("shuffled")}</p> : null}
      <p className="font-medium" id={labelId}>
        {t("choices")}
      </p>
      <ol
        aria-labelledby={labelId}
        className="flex list-inside list-decimal flex-col gap-1 wrap-anywhere"
      >
        {proposal.options.map(label => (
          <li key={label}>{label}</li>
        ))}
      </ol>
      {questions.map(({ extra, key }) => (
        <div key={key}>
          <p className="font-medium wrap-anywhere">
            {extra.question} {extra.optional ? rules("optional") : null}
          </p>
          <p className="text-muted-foreground">
            {extra.mode === "single"
              ? rules("single")
              : rules("multiple", { count: extra.maxChoices })}
          </p>
          <ol className="list-inside list-decimal wrap-anywhere">
            {extra.options.map(choice => (
              <li key={choice}>{choice}</li>
            ))}
          </ol>
        </div>
      ))}
      <PollRules
        allowVoteChange={proposal.allowVoteChange}
        closesAt={proposal.closesAt}
        maxChoices={proposal.maxChoices}
        mode={proposal.mode}
        results={proposal.results}
      />
    </div>
  );
};

/** Why the poll is held back, and the change waiting for a moderator. */
const PollNotices = ({
  children,
  viewer: { held, proposal },
}: {
  /** The buttons that decide the waiting change. */
  children: React.ReactNode;
  viewer: ForumPollViewer;
}) => {
  const t = useTranslations("@vitnode/forum.polls.manage");

  return (
    <>
      {held ? (
        <Alert variant="warning">
          <AlertTitle>{t("held.title")}</AlertTitle>
          <AlertDescription>{t("held.desc")}</AlertDescription>
        </Alert>
      ) : null}
      {proposal ? (
        <Alert>
          <AlertTitle>{t("proposal.title")}</AlertTitle>
          <AlertDescription className="wrap-anywhere">
            {t("proposal.desc", { question: proposal.question })}
          </AlertDescription>
          <ProposedPoll proposal={proposal} />
          {children}
        </Alert>
      ) : null}
    </>
  );
};

/**
 * What the author and moderators may do with a poll: edit or remove it before
 * anyone voted, close and reopen it, hide it from readers, and decide a change
 * waiting for review. Loaded only for viewers who may do any of it.
 */
const PollManage = ({
  action,
  allowResultsBeforeVote,
  onChange,
  state,
  topicId,
}: {
  action?: React.ReactNode;
  allowResultsBeforeVote: boolean;
  onChange: OnChange;
  state: ForumPollState;
  topicId: number;
}) => {
  // Stays after closing, for the exit animation. Each opening has its own key,
  // so an abandoned draft doesn't come back.
  const [editor, setEditor] = React.useState<null | {
    key: number;
    open: boolean;
  }>(null);
  const { busy, run } = usePollAction({ onChange, topicId });
  const { poll, viewer } = state;
  if (!poll || !viewer) return null;
  const { proposal } = viewer;
  const actionProps = { busy, run, topicId };

  return (
    <div className="border-border flex flex-col gap-3 border-t pt-2">
      <PollNotices viewer={viewer}>
        {proposal && viewer.canReviewProposal ? (
          <ReviewProposalButtons
            proposedAt={proposal.proposedAt}
            {...actionProps}
          />
        ) : null}
      </PollNotices>

      {viewer.canEdit || viewer.canClose || viewer.canModerate ? (
        <ManageDisclosure action={action} suppressed={viewer.suppressed}>
          <PollActions
            onEdit={() => {
              setEditor(last => ({ key: (last?.key ?? 0) + 1, open: true }));
            }}
            poll={poll}
            viewer={viewer}
            {...actionProps}
          />
        </ManageDisclosure>
      ) : (
        action
      )}

      {editor ? (
        <EditPollDialog
          allowResultsBeforeVote={allowResultsBeforeVote}
          onChange={onChange}
          key={editor.key}
          onOpenChange={open => {
            setEditor(last => last && { ...last, open });
          }}
          open={editor.open}
          state={state}
          topicId={topicId}
        />
      ) : null}
    </div>
  );
};

export default PollManage;
