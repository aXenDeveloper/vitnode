import {
  ArrowsClockwiseIcon,
  ChatsCircleIcon,
} from "@phosphor-icons/react/ssr";
import { AiSummary } from "@vitnode/core/components/ui/ai-summary";
import { Button } from "@vitnode/core/components/ui/button";
import { TooltipWithContent } from "@vitnode/core/components/ui/tooltip";
import React from "react";

const MESSAGES = [
  {
    author: "Ada",
    id: "ada",
    text: "Let’s publish the release notes on Monday.",
  },
  {
    author: "Maya",
    id: "maya",
    text: "Monday works, I’ll add the editor screenshots.",
  },
  { author: "Noah", id: "noah", text: "Who gets the announcement email?" },
  { author: "Iris", id: "iris", text: "Only people who follow the changelog." },
  { author: "Maya", id: "maya-2", text: "Screenshots are in the draft now." },
  { author: "Ada", id: "ada-2", text: "Thanks! I’ll schedule it for 10:00." },
];

const SUMMARIES = [
  {
    detail: "Changelog followers get an email at 10:00.",
    headline: "Release notes go out Monday",
  },
  {
    detail: "Publishing at 10:00, with an email to changelog followers.",
    headline: "Ada schedules the notes for Monday",
  },
];

const AiSummaryPreview = () => {
  const [version, setVersion] = React.useState(0);
  const [summarizing, setSummarizing] = React.useState(false);

  React.useEffect(() => {
    if (!summarizing) return;
    const timer = setTimeout(() => {
      setSummarizing(false);
      setVersion(current => (current + 1) % SUMMARIES.length);
    }, 1400);

    return () => clearTimeout(timer);
  }, [summarizing]);

  return (
    <AiSummary
      {...SUMMARIES[version]}
      action={
        <TooltipWithContent text="Summarize again">
          <Button
            aria-label="Summarize again"
            disabled={summarizing}
            onClick={() => setSummarizing(true)}
            size="icon-sm"
            variant="ghost"
          >
            <ArrowsClockwiseIcon aria-hidden />
          </Button>
        </TooltipWithContent>
      }
      byline="Summarized by AI"
      className="not-prose w-full max-w-md"
      lessLabel="Show less"
      messages={MESSAGES}
      messagesLabel="Messages in Release 2.0"
      moreLabel={count => `+ ${count} more`}
      source="Release 2.0"
      sourceIcon={<ChatsCircleIcon aria-hidden weight="duotone" />}
      sourceMeta="6 messages"
      status={summarizing ? "summarizing" : "ready"}
      summarizingLabel="Summarizing 6 messages"
      time="5 min ago"
    />
  );
};

export default AiSummaryPreview;
