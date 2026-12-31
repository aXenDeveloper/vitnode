import { SparkleIcon } from "@phosphor-icons/react/ssr";
import React from "react";

import { ActionSwapText } from "./action-swap";
import { AutoHeight } from "./auto-height";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "./card";
import { Skeleton } from "./skeleton";
import { Spinner } from "./spinner";
import { ValueSwap } from "./value-swap";
import { countWrittenWords, WrittenText } from "./written-text";

export interface AiSummaryMessage {
  author: React.ReactNode;
  id: React.Key;
  /** What they wrote. Pass a link to let people open the original. */
  text: React.ReactNode;
}

export interface AiSummaryProps {
  /** A control in the header, such as a dismiss button. */
  action?: React.ReactNode;
  /** Credits the model: "Summarized by GPT-5". */
  byline?: React.ReactNode;
  className?: string;
  defaultExpanded?: boolean;
  /** The second line of the summary. Rendered as text. */
  detail?: string;
  /** Shown in place of the summary when there is no `headline` yet. */
  emptyState?: React.ReactNode;
  /** The summary in one line. Rendered as text. */
  headline?: string;
  /** Label of the button that folds the messages again. */
  lessLabel: string;
  /** The original messages under the summary. */
  messages: readonly AiSummaryMessage[];
  /** Names the messages for screen readers. */
  messagesLabel: string;
  /** Label of the button that shows the folded messages. */
  moreLabel: (count: number) => string;
  /** Messages shown before the rest folds. Defaults to `4`; `0` folds them all. */
  previewCount?: number;
  /** The topic, channel or inbox that was summarized. */
  source: React.ReactNode;
  sourceIcon?: React.ReactNode;
  /** A short fact under the source, such as "6 messages". */
  sourceMeta?: React.ReactNode;
  /** `summarizing` shows placeholders. The words write themselves in once it is `ready`. */
  status?: "ready" | "summarizing";
  /** Replaces the byline while summarizing: "Summarizing 6 messages". */
  summarizingLabel?: React.ReactNode;
  /** When the discussion was last active. */
  time?: React.ReactNode;
}

/**
 * A discussion folded into one headline, with the original messages underneath.
 * The host writes the summary and decides which messages the reader may see.
 *
 * @example
 * <AiSummary
 *   byline="Summarized by GPT-5"
 *   headline="Release moved to Monday"
 *   lessLabel="Show less"
 *   messages={messages}
 *   messagesLabel="Messages in Release plan"
 *   moreLabel={count => `+ ${count} more`}
 *   source="Release plan"
 * />
 */
export function AiSummary({
  action,
  byline,
  className,
  defaultExpanded = false,
  detail,
  emptyState,
  headline,
  lessLabel,
  messages,
  messagesLabel,
  moreLabel,
  previewCount = 4,
  source,
  sourceIcon,
  sourceMeta,
  status = "ready",
  summarizingLabel,
  time,
}: AiSummaryProps) {
  const id = React.useId();
  const [expanded, setExpanded] = React.useState(defaultExpanded);
  const [written, setWritten] = React.useState({
    detail,
    headline,
    status,
    times: 0,
  });
  // A summary that was there on load is plain text. Each one after it is written in.
  if (
    written.status !== status ||
    written.headline !== headline ||
    written.detail !== detail
  ) {
    setWritten({
      detail,
      headline,
      status,
      times: written.times + Number(status === "ready"),
    });
  }

  const summarizing = status === "summarizing";
  const write = written.times > 0;
  const hidden = Math.max(0, messages.length - previewCount);
  const headlineWords = countWrittenWords(headline ?? "");
  const words = headlineWords + countWrittenWords(detail ?? "");
  const credit = summarizing ? summarizingLabel : headline ? byline : null;

  return (
    <Card
      aria-labelledby={`${id}-source`}
      className={className}
      render={<article />}
      variant="secondary"
    >
      <CardHeader className="gap-x-3">
        {sourceIcon && (
          <CardIcon className="bg-background ring-border dark:bg-card row-end-3 size-9 rounded-lg ring-1 [&>svg:not([class*='size-'])]:size-4.5">
            {sourceIcon}
          </CardIcon>
        )}
        <CardTitle id={`${id}-source`} render={<h3 />}>
          {source}
        </CardTitle>
        {sourceMeta && (
          <CardDescription className="text-xs leading-4 tabular-nums">
            {sourceMeta}
          </CardDescription>
        )}
        {(time ?? action) && (
          <CardAction className="text-muted-foreground text-xs">
            {time}
            {action}
          </CardAction>
        )}
      </CardHeader>

      <div
        aria-busy={summarizing}
        aria-live="polite"
        className="px-(--card-gap) pt-1 pb-3"
        data-slot="ai-summary-text"
      >
        <AutoHeight>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
            <span
              aria-hidden
              className="bg-primary/10 text-primary dark:bg-primary/20 grid size-9 place-items-center rounded-lg"
            >
              <SparkleIcon className="size-4.5" weight="duotone" />
            </span>
            <div className="flex min-w-0 flex-col gap-2">
              <div className="relative grid *:col-start-1 *:row-start-1">
                <div
                  aria-hidden={summarizing || undefined}
                  className={
                    summarizing
                      ? "opacity-0 transition-opacity duration-150 motion-reduce:transition-none"
                      : undefined
                  }
                  key={written.times}
                >
                  {headline ? (
                    <>
                      <h4 className="text-lg leading-7 font-semibold text-pretty">
                        <WrittenText
                          text={headline}
                          total={words}
                          write={write}
                        />
                      </h4>
                      {detail && (
                        <p className="text-muted-foreground leading-6 text-pretty">
                          <WrittenText
                            start={headlineWords}
                            text={detail}
                            total={words}
                            write={write}
                          />
                        </p>
                      )}
                    </>
                  ) : (
                    !summarizing && (
                      <p className="text-muted-foreground py-1.5 leading-6 text-pretty">
                        {emptyState}
                      </p>
                    )
                  )}
                </div>
                <div
                  aria-hidden
                  className={
                    summarizing
                      ? "transition-opacity duration-200 motion-reduce:transition-none"
                      : "invisible absolute inset-x-0 top-0 opacity-0 transition-[opacity,visibility] duration-150 motion-reduce:transition-none"
                  }
                >
                  <div className="flex h-7 items-center">
                    <Skeleton className="h-4 w-4/5" />
                  </div>
                  <div className="flex h-6 items-center">
                    <Skeleton className="h-3 w-3/5" />
                  </div>
                </div>
              </div>
              {credit && (
                <div className="text-muted-foreground flex min-h-5 text-xs font-medium">
                  <ValueSwap swapKey={summarizing ? "summarizing" : "ready"}>
                    <span className="flex min-w-0 items-center gap-1.5">
                      {summarizing && (
                        <Spinner
                          aria-hidden
                          className="text-primary size-3.5"
                        />
                      )}
                      <span className="min-w-0 truncate">{credit}</span>
                    </span>
                  </ValueSwap>
                </div>
              )}
            </div>
          </div>
        </AutoHeight>
      </div>

      {messages.length > 0 && (
        <CardPanel className="flex-none px-(--card-gap) py-2">
          <ul
            aria-label={messagesLabel}
            className="border-none!"
            id={`${id}-messages`}
          >
            {messages.map((message, index) => {
              const folded = !expanded && index >= previewCount;

              return (
                <li
                  className="ease-fluid grid grid-rows-[1fr] transition-[grid-template-rows,opacity,visibility] duration-250 data-folded:invisible data-folded:grid-rows-[0fr] data-folded:opacity-0 data-folded:duration-180 data-folded:ease-in-out motion-reduce:transition-none"
                  data-folded={folded || undefined}
                  inert={folded}
                  key={message.id}
                >
                  <div className="grid min-h-0 grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 overflow-hidden leading-5 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
                    <span className="truncate py-1 font-medium">
                      {message.author}
                    </span>
                    <div className="text-muted-foreground min-w-0 py-1">
                      {message.text}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {hidden > 0 && (
            <button
              aria-controls={`${id}-messages`}
              aria-expanded={expanded}
              className="text-muted-foreground hover:text-foreground focus-visible:outline-ring relative flex min-h-7 w-fit cursor-pointer items-center rounded-sm text-xs font-medium underline-offset-4 transition-colors duration-150 hover:underline focus-visible:outline-2 pointer-coarse:min-h-11"
              onClick={() => setExpanded(!expanded)}
              type="button"
            >
              <ActionSwapText value={expanded ? "less" : "more"}>
                {expanded ? lessLabel : moreLabel(hidden)}
              </ActionSwapText>
            </button>
          )}
        </CardPanel>
      )}
    </Card>
  );
}
