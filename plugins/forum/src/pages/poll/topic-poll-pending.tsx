import { Skeleton } from "@vitnode/core/components/ui/skeleton";
import React from "react";
import { useTranslations } from "use-intl";

import type { ForumPollDescriptor } from "@/polls/read-contract";

/** Shared from the first render, before the viewer's private ballot loads. */
export const TopicPollFrame = ({
  children,
  heading,
  question,
  summary,
  title,
  description,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
  heading?: React.ReactNode;
  question: string;
  summary: React.ReactNode;
}) => {
  const titleId = React.useId();
  const t = useTranslations("@vitnode/forum.polls");

  return (
    <section
      aria-labelledby={titleId}
      className="bg-card text-card-foreground border-primary/30 @container my-4 flex min-w-0 flex-col gap-4 rounded-xl border p-4 shadow-sm sm:gap-5 sm:p-5"
    >
      <header className="flex flex-col gap-2">
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2 text-sm font-medium">
          {heading ?? <Skeleton className="h-7 w-16" />}
        </div>
        <h2
          className="text-xl leading-tight font-semibold tracking-tight text-pretty wrap-anywhere @lg:text-2xl"
          id={titleId}
        >
          <span className="sr-only">{t("title")} </span>
          {title ?? question}
        </h2>
        {description ? (
          <p className="text-sm wrap-anywhere whitespace-pre-line">
            {description}
          </p>
        ) : null}
        {title ? <p className="font-medium wrap-anywhere">{question}</p> : null}
        {summary}
      </header>
      {children}
    </section>
  );
};

/** Keep the public labels and the space for each private result in the initial HTML. */
export const PollPendingRows = ({ poll }: { poll: ForumPollDescriptor }) => (
  <div aria-busy className="flex flex-col gap-4">
    {[poll, ...(poll.additionalQuestions ?? [])].map(group => (
      <React.Fragment key={group.options[0]?.id}>
        {poll.additionalQuestions?.length ? (
          <h3 className="font-semibold wrap-anywhere">{group.question}</h3>
        ) : null}
        {group.options.map(option => (
          <div
            className="flex flex-col gap-2 text-sm leading-6 font-medium wrap-anywhere"
            key={option.id}
          >
            {option.label}
            <Skeleton className="h-1.75 rounded-full" />
          </div>
        ))}
      </React.Fragment>
    ))}
    <Skeleton className="h-9 w-32" />
  </div>
);

/** The poll's place while its code loads, with one row per public choice. */
export const TopicPollPending = ({ poll }: { poll: ForumPollDescriptor }) => {
  const t = useTranslations("@vitnode/forum.polls");
  return (
    <TopicPollFrame
      title={poll.title}
      description={poll.description}
      question={
        poll.additionalQuestions?.length
          ? t("questions", { count: 1 + poll.additionalQuestions.length })
          : poll.question
      }
      summary={<Skeleton className="h-5 w-48 max-w-full" />}
    >
      <PollPendingRows poll={poll} />
    </TopicPollFrame>
  );
};
