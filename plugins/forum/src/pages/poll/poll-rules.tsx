import {
  ArrowsClockwiseIcon,
  CheckSquareIcon,
  ClockIcon,
  EyeIcon,
  LockSimpleIcon,
  RadioButtonIcon,
} from "@phosphor-icons/react/ssr";
import { lineIcon } from "@vitnode/core/lib/line-icon";
import { useFormatter, useTranslations } from "use-intl";

import type { ForumPollMode, ForumPollResults } from "@/polls/contract";

const ArrowsClockwiseLineIcon = lineIcon(ArrowsClockwiseIcon);

/**
 * The poll's rules in words, so a reader knows before voting how many choices
 * they get, when the totals show, whether they can change their vote and when
 * the poll closes.
 */
export const PollRules = ({
  allowVoteChange,
  closedAt = null,
  closesAt,
  maxChoices,
  mode,
  perQuestion = false,
  results,
}: {
  allowVoteChange: boolean;
  closedAt?: null | string;
  closesAt: null | string;
  maxChoices: number;
  mode: ForumPollMode;
  /** The choice limit is shown beside each question, or a ranking has none. */
  perQuestion?: boolean;
  results: ForumPollResults;
}) => {
  const t = useTranslations("@vitnode/forum.polls.rules");
  const format = useFormatter();
  const when = (iso: string) =>
    format.dateTime(new Date(iso), {
      dateStyle: "medium",
      timeStyle: "short",
    });
  const items = [
    ...(perQuestion
      ? []
      : [
          {
            icon: mode === "single" ? RadioButtonIcon : CheckSquareIcon,
            id: "mode",
            text:
              mode === "single"
                ? t("single")
                : t("multiple", { count: maxChoices }),
          },
        ]),
    {
      icon: EyeIcon,
      id: "results",
      // Once closed, everyone who reads the topic sees the totals.
      text: closedAt ? t("results_final") : t(`results.${results}`),
    },
    {
      icon: ArrowsClockwiseLineIcon,
      id: "change",
      text: allowVoteChange ? t("change_allowed") : t("change_final"),
    },
    closedAt
      ? {
          icon: LockSimpleIcon,
          id: "closed",
          text: t("closed", { date: when(closedAt) }),
        }
      : {
          icon: ClockIcon,
          id: "deadline",
          text: closesAt ? t("closes", { date: when(closesAt) }) : t("open"),
        },
  ];

  return (
    <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1.5 text-sm leading-relaxed">
      {items.map(({ icon: Icon, id, text }) => (
        <li className="flex items-center gap-1.5" key={id}>
          <Icon aria-hidden className="size-4 shrink-0" weight="duotone" />
          {text}
        </li>
      ))}
    </ul>
  );
};
