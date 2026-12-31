import { Poll } from "@vitnode/core/components/ui/poll";
import React from "react";

const DATES = [
  { id: 1, label: "April 18", votes: 21 },
  { id: 2, label: "April 25", votes: 14 },
  { id: 3, label: "May 9", votes: 5 },
];

const OTHER_VOTERS = 40;

const PollLiveResultsPreview = () => {
  const [choice, setChoice] = React.useState<number[]>([1]);

  return (
    <div className="not-prose @container flex w-full flex-col gap-3">
      <h3 className="font-medium text-balance">When should we meet?</h3>
      <Poll
        aria-label="When should we meet?"
        labels={{
          votes: count => (count === 1 ? "vote" : "votes"),
          yourChoice: "Your choice",
        }}
        onValueChange={setChoice}
        options={DATES}
        results={{
          options: DATES.map(date => ({
            id: date.id,
            votes: date.votes + (choice.includes(date.id) ? 1 : 0),
          })),
          voters: OTHER_VOTERS + choice.length,
        }}
        value={choice}
      />
    </div>
  );
};

export default PollLiveResultsPreview;
