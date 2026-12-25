import {
  ArrowClockwiseIcon,
  ChecksIcon,
  SparkleIcon,
  StopIcon,
  XIcon,
} from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import { HrefLink } from "@vitnode/core/tanstack/link";
import React from "react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "use-intl";

import type { Summary, SummaryContent } from "@/contract/ai";
import type { Conversation } from "@/contract/conversations";
import type { ViewerProfile } from "@/contract/settings";

import { useChatsErrorText } from "@/client/error-text";

import { useThread } from "../thread/thread-context";
import { isWorthSummary, type SummaryState } from "./use-summary";

const SECTIONS = [
  "topics",
  "decisions",
  "actions",
  "questions",
] as const satisfies readonly (keyof SummaryContent)[];

const SETTINGS_HREF = "/chats/settings";

/** Why there is no summary to ask for, when the viewer can do something about it. */
const AiNote = ({
  block,
  hasOwnConsent,
}: {
  block: "consent" | "not_allowed";
  hasOwnConsent: boolean;
}) => {
  const t = useTranslations("@vitnode/chats.ai.blocked");

  return (
    <p className="text-muted-foreground px-2 text-center text-xs text-balance">
      {block === "consent" && !hasOwnConsent ? t("consent_own") : t(block)}
      {block === "consent" && !hasOwnConsent && (
        <>
          {" "}
          <HrefLink
            className="text-foreground underline underline-offset-3"
            href={SETTINGS_HREF}
          >
            {t("settings")}
          </HrefLink>
        </>
      )}
    </p>
  );
};

const SummaryPoints = ({ summary }: { summary: Summary }) => {
  const t = useTranslations("@vitnode/chats.ai.summary");
  const { commands } = useThread();
  // One number per cited message through the whole card, in reading order.
  const numbers = React.useMemo(() => {
    const ids = SECTIONS.flatMap(section =>
      summary.content[section].flatMap(point => point.messageIds),
    );

    return new Map([...new Set(ids)].map((id, index) => [id, index + 1]));
  }, [summary]);
  const sections = SECTIONS.filter(
    section => summary.content[section].length > 0,
  );
  if (sections.length === 0) {
    return <p className="text-muted-foreground text-sm">{t("empty")}</p>;
  }

  return sections.map(section => (
    <section className="flex flex-col gap-1" key={section}>
      <h4 className="text-sm font-medium">{t(section)}</h4>
      <ul className="flex list-disc flex-col gap-1.5 ps-4.5 text-sm">
        {summary.content[section].map(point => (
          <li className="wrap-anywhere" key={point.text}>
            {point.text}{" "}
            <span className="inline-flex flex-wrap gap-1 align-middle">
              {point.messageIds.map(id => {
                const sequence = summary.sequences[id];
                const number = numbers.get(id) ?? 0;

                return sequence === undefined ? null : (
                  <Button
                    aria-label={t("sources", { number })}
                    className="h-5 min-w-5 px-1 tabular-nums"
                    key={id}
                    onClick={() => {
                      commands.jumpTo(sequence);
                    }}
                    size="xs"
                    variant="outline"
                  >
                    {number}
                  </Button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  ));
};

const SummaryCard = ({
  onDismiss,
  onMarkRead,
  summary,
}: {
  onDismiss: () => void;
  onMarkRead: () => Promise<void>;
  summary: Summary;
}) => {
  const t = useTranslations("@vitnode/chats.ai.summary");
  const format = useFormatter();
  const errorText = useChatsErrorText();
  const [isMarking, setIsMarking] = React.useState(false);
  const titleId = React.useId();
  const time = (iso: string) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      month: "short",
    });

  return (
    <section
      aria-labelledby={titleId}
      className="bg-muted/50 flex flex-col gap-3 rounded-xl border p-4"
    >
      <header className="flex items-start gap-2">
        <SparkleIcon
          aria-hidden
          className="text-primary mt-0.5 size-4 shrink-0"
          weight="duotone"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="text-sm font-semibold" id={titleId}>
            {t("title")}
          </h3>
          <p className="text-muted-foreground text-xs tabular-nums">
            {t("range", {
              count: summary.messageCount,
              from: time(summary.from),
              to: time(summary.to),
            })}
          </p>
          {summary.omittedCount > 0 && (
            <p className="text-muted-foreground text-xs tabular-nums">
              {t("omitted", { count: summary.omittedCount })}
            </p>
          )}
        </div>
        <TooltipWithContent text={t("dismiss")}>
          <Button
            aria-label={t("dismiss")}
            className="-me-1.5 -mt-1"
            onClick={onDismiss}
            size="icon-sm"
            variant="ghost"
          >
            <XIcon aria-hidden />
          </Button>
        </TooltipWithContent>
      </header>
      <SummaryPoints summary={summary} />
      <footer className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground min-w-0 flex-1 basis-40 text-xs">
          {t("disclaimer")}
        </p>
        <Button
          isLoading={isMarking}
          onClick={async () => {
            setIsMarking(true);
            try {
              await onMarkRead();
            } catch (error) {
              toast.error(t("mark_read_failed"), {
                description: errorText(error),
              });
            } finally {
              setIsMarking(false);
            }
          }}
          size="sm"
          variant="outline"
        >
          <ChecksIcon aria-hidden />
          {t("mark_read")}
        </Button>
      </footer>
    </section>
  );
};

/** At the unread divider: asks for a summary of what follows, and shows it. */
export const SummaryPanel = ({
  conversation,
  profile,
  state,
  unreadCount,
}: {
  conversation: Conversation;
  profile: undefined | ViewerProfile;
  state: SummaryState;
  unreadCount: number;
}) => {
  const t = useTranslations("@vitnode/chats.ai.summary");
  const errorText = useChatsErrorText();
  const { aiBlock, canSummarize } = conversation.capabilities;
  const isWorthIt = isWorthSummary(profile, unreadCount);
  const { cancel, dismiss, error, generate, isGenerating, markRead, summary } =
    state;

  if (!profile || !isWorthIt) return null;
  if (!canSummarize) {
    return aiBlock === "consent" || aiBlock === "not_allowed" ? (
      <AiNote
        block={aiBlock}
        hasOwnConsent={
          conversation.kind === "global"
            ? profile.preferences.aiGlobal
            : profile.preferences.aiPrivate
        }
      />
    ) : null;
  }
  if (summary) {
    return (
      <SummaryCard
        onDismiss={() => void dismiss()}
        onMarkRead={markRead}
        summary={summary}
      />
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
      {isGenerating ? (
        <>
          <span
            className="text-muted-foreground shimmer motion-reduce:shimmer-none"
            role="status"
          >
            {t("generating")}
          </span>
          <Button onClick={cancel} size="sm" variant="ghost">
            <StopIcon aria-hidden weight="duotone" />
            {t("cancel")}
          </Button>
        </>
      ) : error ? (
        <>
          <span className="text-destructive text-center" role="alert">
            {t("failed")}. {errorText(error)}
          </span>
          <Button onClick={() => void generate()} size="sm" variant="outline">
            <ArrowClockwiseIcon aria-hidden />
            {t("retry")}
          </Button>
        </>
      ) : (
        <Button onClick={() => void generate()} size="sm" variant="outline">
          <SparkleIcon aria-hidden weight="duotone" />
          {t("action")}
        </Button>
      )}
    </div>
  );
};
