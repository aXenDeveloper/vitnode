import { EyeIcon, MapPinIcon, XIcon } from "@phosphor-icons/react/ssr";
import { AiSummary } from "@vitnode/core/components/ui/ai-summary";
import { Button } from "@vitnode/core/components/ui/button";
import React from "react";

const MESSAGES = [
  { author: "Noah", id: "noah", text: "The café is closed on April 9." },
  { author: "Iris", id: "iris", text: "The city library has a free room." },
  { author: "Maya", id: "maya", text: "I booked it, doors open at 18:00." },
];

const AiSummaryCollapsedPreview = () => {
  const [dismissed, setDismissed] = React.useState(false);

  return (
    <div className="not-prose flex min-h-52 w-full max-w-md flex-col justify-center">
      {dismissed ? (
        <Button
          className="self-center"
          onClick={() => setDismissed(false)}
          variant="outline"
        >
          <EyeIcon aria-hidden weight="duotone" />
          Show summary
        </Button>
      ) : (
        <AiSummary
          action={
            <Button
              aria-label="Dismiss summary"
              onClick={() => setDismissed(true)}
              size="icon-sm"
              variant="ghost"
            >
              <XIcon aria-hidden />
            </Button>
          }
          byline="Summarized by AI"
          detail="Doors open at 18:00 on April 9."
          headline="The meetup moves to the city library"
          lessLabel="Hide messages"
          messages={MESSAGES}
          messagesLabel="Messages in April meetup"
          moreLabel={count => `Show ${count} messages`}
          previewCount={0}
          source="April meetup"
          sourceIcon={<MapPinIcon aria-hidden weight="duotone" />}
          sourceMeta="3 replies since Tuesday"
        />
      )}
    </div>
  );
};

export default AiSummaryCollapsedPreview;
