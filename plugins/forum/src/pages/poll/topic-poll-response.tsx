import {
  CheckCircleIcon,
  ClockIcon,
  EyeSlashIcon,
  LockSimpleIcon,
  PauseCircleIcon,
  ProhibitIcon,
  SignInIcon,
} from "@phosphor-icons/react/ssr";
import { useLocation } from "@tanstack/react-router";
import { buttonVariants } from "@vitnode/core/components/ui/button";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import { lineIcon } from "@vitnode/core/lib/line-icon";
import { HrefLink } from "@vitnode/core/tanstack/link";
import { useFormatter, useTranslations } from "use-intl";

import type { ForumPollDescriptor, ForumPollViewer } from "@/polls/contract";

import { pollLeaders, pollQuestions } from "@/polls/contract";

import { loginHref } from "../forum-links";

const BLOCK_ICONS = {
  already_voted: CheckCircleIcon,
  closed: LockSimpleIcon,
  no_permission: ProhibitIcon,
  not_published: EyeSlashIcon,
  sign_in: lineIcon(SignInIcon),
  scheduled: ClockIcon,
  ineligible: ProhibitIcon,
  topic_closed: PauseCircleIcon,
} as const;

/** How many choices a ballot takes, and whether it can change later. */
const VotingRules = ({ poll }: { poll: ForumPollDescriptor }) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <>
      <span>
        {poll.ranked
          ? t("rules.ranked")
          : poll.additionalQuestions?.length
            ? t("vote.complete")
            : poll.mode === "single"
              ? t("rules.single")
              : t("rules.multiple", { count: poll.maxChoices })}
      </span>
      <span aria-hidden className="@max-2xs:hidden">
        ·
      </span>
      <span>
        {t(
          poll.allowVoteChange ? "rules.change_allowed" : "rules.change_final",
        )}
      </span>
    </>
  );
};

const VoterCount = ({ voters }: { voters: number }) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <span className="inline-flex items-center gap-1">
      <SlidingNumber className="text-foreground font-medium" value={voters} />
      {t("results.voters", { count: voters })}
    </span>
  );
};

/** The voters, and in a multiple choice poll everything they chose. */
const PollTotals = ({
  poll,
  results,
}: {
  poll: ForumPollDescriptor;
  results: NonNullable<ForumPollViewer["results"]>;
}) => {
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <>
      <VoterCount voters={results.voters} />
      {!poll.ranked &&
      !poll.additionalQuestions?.length &&
      poll.mode === "multiple" ? (
        <span className="inline-flex items-center gap-1">
          <SlidingNumber
            className="text-foreground font-medium"
            value={results.selections}
          />
          {t("results.selections", { count: results.selections })}
        </span>
      ) : null}
      {!poll.ranked &&
      !poll.additionalQuestions?.length &&
      pollLeaders(results.options).length > 1 ? (
        <span>{t("results.tie")}</span>
      ) : null}
    </>
  );
};

/**
 * When the poll closes, or when it closed. Server and browser can word the
 * same date differently, so its text sits alone in an element that keeps the
 * server's, like `DateFormat`.
 */
const PollDeadline = ({ poll }: { poll: ForumPollDescriptor }) => {
  const t = useTranslations("@vitnode/forum.polls");
  const format = useFormatter();
  const deadline = poll.closedAt ?? poll.closesAt;
  if (!deadline) return null;

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {poll.closedAt ? (
        <LockSimpleIcon
          aria-hidden
          className="size-4 shrink-0"
          weight="duotone"
        />
      ) : (
        <ClockIcon aria-hidden className="size-4 shrink-0" weight="duotone" />
      )}
      <span suppressHydrationWarning>
        {t(poll.closedAt ? "rules.closed" : "rules.closes", {
          date: format.dateTime(new Date(deadline), {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        })}
      </span>
    </span>
  );
};

/** The voting rules while the member fills a ballot, otherwise the totals they may see; and the deadline. */
export const PollSummary = ({
  poll,
  voting,
  viewer,
}: {
  poll: ForumPollDescriptor;
  viewer: ForumPollViewer;
  voting: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  const format = useFormatter();

  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-5 @sm:gap-x-3">
      {voting ? (
        <VotingRules poll={poll} />
      ) : viewer.results ? (
        <PollTotals poll={poll} results={viewer.results} />
      ) : viewer.ballot ? (
        <span>{t("results.your_vote")}</span>
      ) : null}
      {poll.opensAt && viewer.voteBlock === "scheduled" ? (
        <span suppressHydrationWarning>
          {t("rules.opens", {
            date: format.dateTime(new Date(poll.opensAt), {
              dateStyle: "medium",
              timeStyle: "short",
            }),
          })}
        </span>
      ) : null}
      <PollDeadline poll={poll} />
    </div>
  );
};

/** Why the viewer cannot vote now, and what they can do about it. */
const PollBlockNote = ({
  block,
}: {
  block: NonNullable<ForumPollViewer["voteBlock"]>;
}) => {
  const t = useTranslations("@vitnode/forum.polls.state");
  const Icon = BLOCK_ICONS[block];

  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-2 text-sm leading-relaxed">
      <span className="flex items-center gap-1.5">
        <Icon aria-hidden className="size-4 shrink-0" weight="duotone" />
        {t(block)}
      </span>
      {block === "sign_in" ? <SignInLink /> : null}
    </div>
  );
};

/** Signs the reader in and brings them back to the poll. */
const SignInLink = () => {
  const t = useTranslations("@vitnode/forum.polls.state");
  const href = useLocation({
    select: ({ pathname, searchStr }) => loginHref(`${pathname}${searchStr}`),
  });

  return (
    <HrefLink
      className={buttonVariants({ size: "sm", variant: "outline" })}
      href={href}
    >
      <SignInIcon aria-hidden />
      {t("sign_in_action")}
    </HrefLink>
  );
};

/** What still hides the totals: the viewer's own vote, or the poll's end. */
const HiddenResultsNote = ({
  until,
}: {
  until: NonNullable<ForumPollViewer["resultsHiddenUntil"]>;
}) => {
  const t = useTranslations("@vitnode/forum.polls.results");

  return (
    <span className="flex items-center gap-1.5">
      <EyeSlashIcon aria-hidden className="size-4 shrink-0" weight="duotone" />
      {t(until === "vote" ? "hidden_until_vote" : "hidden_until_close")}
    </span>
  );
};

/** Why voting is blocked, unless the ballot or the deadline already says so. */
const unexplainedBlockOf = (
  poll: ForumPollDescriptor,
  { voteBlock }: ForumPollViewer,
): ForumPollViewer["voteBlock"] =>
  voteBlock === "already_voted" ||
  // Signing in doesn't open a closed poll.
  (poll.closedAt && (voteBlock === "closed" || voteBlock === "sign_in"))
    ? null
    : voteBlock;

/** What there is to say under the choices: hidden results, a blocked vote, how to read the totals. */
const pollNotesOf = (
  poll: ForumPollDescriptor,
  viewer: ForumPollViewer,
  voting: boolean,
) => ({
  block: unexplainedBlockOf(poll, viewer),
  empty: viewer.results?.voters === 0 && !voting,
  multiple:
    viewer.results !== null &&
    !poll.ranked &&
    pollQuestions(poll).some(({ mode }) => mode === "multiple"),
  until: viewer.resultsHiddenUntil,
});

/** The notes under the choices, beside the ballot's actions. */
export const PollResponse = ({
  children,
  poll,
  viewer,
  voting,
}: {
  children: React.ReactNode;
  poll: ForumPollDescriptor;
  viewer: ForumPollViewer;
  voting: boolean;
}) => {
  const t = useTranslations("@vitnode/forum.polls");
  const notes = pollNotesOf(poll, viewer, voting);
  const { block, empty, multiple, until } = notes;
  if (!voting && !children && !Object.values(notes).some(Boolean)) return null;

  return (
    <div className="text-muted-foreground flex flex-wrap items-center justify-end gap-2 text-sm leading-relaxed @max-sm:flex-col @max-sm:items-stretch">
      <div className="flex min-w-0 flex-1 flex-col gap-1 empty:hidden">
        {until ? <HiddenResultsNote until={until} /> : null}
        {viewer.results && voting ? (
          <VoterCount voters={viewer.results.voters} />
        ) : null}
        {empty ? <span>{t("results.empty")}</span> : null}
        {block ? <PollBlockNote block={block} /> : null}
        {multiple ? (
          <span className="text-pretty">{t("results.multiple_note")}</span>
        ) : null}
      </div>
      {children}
    </div>
  );
};
