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

import { pollLeaders } from "@/polls/contract";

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
  const results = viewer.results;
  const deadline = poll.closedAt ?? poll.closesAt;
  return (
    <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm leading-5 @sm:gap-x-3">
      {voting ? (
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
              poll.allowVoteChange
                ? "rules.change_allowed"
                : "rules.change_final",
            )}
          </span>
        </>
      ) : results ? (
        <>
          <span className="inline-flex items-center gap-1">
            <SlidingNumber
              className="text-foreground font-medium"
              value={results.voters}
            />
            {t("results.voters", { count: results.voters })}
          </span>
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
      ) : viewer.ballot ? (
        <span>{t("results.your_vote")}</span>
      ) : null}
      {poll.opensAt && viewer.voteBlock === "scheduled" ? (
        <span>
          {t("rules.opens", {
            date: format.dateTime(new Date(poll.opensAt), {
              dateStyle: "medium",
              timeStyle: "short",
            }),
          })}
        </span>
      ) : null}
      {deadline ? (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {poll.closedAt ? (
            <LockSimpleIcon
              aria-hidden
              className="size-4 shrink-0"
              weight="duotone"
            />
          ) : (
            <ClockIcon
              aria-hidden
              className="size-4 shrink-0"
              weight="duotone"
            />
          )}
          {t(poll.closedAt ? "rules.closed" : "rules.closes", {
            date: format.dateTime(new Date(deadline), {
              dateStyle: "medium",
              timeStyle: "short",
            }),
          })}
        </span>
      ) : null}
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

/** The notes under the choices - hidden results, hints, why voting is blocked - beside the ballot's actions. */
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
  const until = viewer.resultsHiddenUntil;
  const block = viewer.voteBlock;
  const showBlock =
    block &&
    block !== "already_voted" &&
    !(block === "closed" && poll.closedAt);
  const empty = viewer.results?.voters === 0 && !voting;
  const multipleNote =
    viewer.results &&
    !poll.ranked &&
    (poll.mode === "multiple" ||
      poll.additionalQuestions?.some(extra => extra.mode === "multiple"));
  if (!voting && !until && !empty && !showBlock && !children && !multipleNote)
    return null;

  return (
    <div className="text-muted-foreground flex flex-wrap items-center justify-end gap-2 text-sm leading-relaxed @max-sm:flex-col @max-sm:items-stretch">
      <div className="flex min-w-0 flex-1 flex-col gap-1 empty:hidden">
        {until ? (
          <span className="flex items-center gap-1.5">
            <EyeSlashIcon
              aria-hidden
              className="size-4 shrink-0"
              weight="duotone"
            />
            {t(
              until === "vote"
                ? "results.hidden_until_vote"
                : "results.hidden_until_close",
            )}
          </span>
        ) : null}
        {viewer.results && voting ? (
          <span className="inline-flex items-center gap-1">
            <SlidingNumber
              className="text-foreground font-medium"
              value={viewer.results.voters}
            />
            {t("results.voters", { count: viewer.results.voters })}
          </span>
        ) : null}
        {empty ? <span>{t("results.empty")}</span> : null}
        {showBlock ? <PollBlockNote block={block} /> : null}
        {multipleNote ? (
          <span className="text-pretty">{t("results.multiple_note")}</span>
        ) : null}
      </div>
      {children}
    </div>
  );
};
