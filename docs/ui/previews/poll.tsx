import { CheckIcon, PencilSimpleIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { Poll } from "@vitnode/core/components/ui/poll";
import React from "react";

const MAX_CHOICES = 2;

const TOPICS = [
  { id: 1, label: "Accessible forms", votes: 18 },
  { id: 2, label: "Testing plugins", votes: 11 },
  { id: 3, label: "Themes and dark mode", votes: 24 },
  { id: 4, label: "Moving from another forum", votes: 7 },
];

const OTHER_VOTERS = 38;

const PollPreview = () => {
  const [choices, setChoices] = React.useState<number[]>([]);
  const [voted, setVoted] = React.useState(false);

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Which topics should we cover?</CardTitle>
        <CardDescription>
          Pick up to {MAX_CHOICES} for the community workshop.
        </CardDescription>
      </CardHeader>
      <CardPanel className="@container p-4">
        <Poll
          aria-label="Which topics should we cover?"
          labels={{
            votes: count => (count === 1 ? "vote" : "votes"),
            yourChoice: "Your choice",
          }}
          maxChoices={MAX_CHOICES}
          onValueChange={voted ? undefined : setChoices}
          options={TOPICS}
          results={
            voted
              ? {
                  options: TOPICS.map(topic => ({
                    id: topic.id,
                    votes: topic.votes + (choices.includes(topic.id) ? 1 : 0),
                  })),
                  voters: OTHER_VOTERS + 1,
                }
              : null
          }
          reveal={voted}
          value={choices}
        />
      </CardPanel>
      <CardFooter className="justify-between">
        <span aria-live="polite" className="tabular-nums">
          {voted
            ? `${OTHER_VOTERS + 1} people voted`
            : `${choices.length} of ${MAX_CHOICES} selected`}
        </span>
        {voted ? (
          <Button onClick={() => setVoted(false)} size="sm" variant="outline">
            <PencilSimpleIcon aria-hidden weight="duotone" />
            Change vote
          </Button>
        ) : (
          <Button
            disabled={choices.length === 0}
            onClick={() => setVoted(true)}
            size="sm"
          >
            <CheckIcon aria-hidden />
            Save vote
          </Button>
        )}
      </CardFooter>
    </Card>
  );
};

export default PollPreview;
