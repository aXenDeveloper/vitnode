import { CheckIcon, DotsThreeIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { useState } from "react";

import type { Scenario } from "./comparison";

import { Comparison } from "./comparison";

const Queue = ({ improved }: Scenario) => {
  const [expanded, setExpanded] = useState(false);
  const [approved, setApproved] = useState(false);
  const approve = (
    <Button type="button" onClick={() => setApproved(true)}>
      <CheckIcon aria-hidden />
      Approve reply
    </Button>
  );
  return (
    <>
      {!improved && (
        <div className="grid grid-cols-3 gap-2">
          {["147 members", "38 topics", "904 replies"].map(stat => (
            <span key={stat} className="border-border rounded-lg border p-3">
              {stat}
            </span>
          ))}
        </div>
      )}
      <div role="status">
        {approved ? "Reply approved. Queue empty." : "One reply needs review"}
      </div>
      {!approved && (
        <>
          <div>
            <strong>Lea · Installing the calendar</strong>
            <div>The weekly view works after the update. Thanks!</div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {improved && approve}
            <Button
              type="button"
              variant="outline"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <DotsThreeIcon aria-hidden weight="duotone" />
              {improved ? "Member details" : "More"}
            </Button>
          </div>
          {expanded && (
            <div className="border-border flex flex-wrap items-center gap-3 rounded-lg border p-3">
              <span>Member since May · 12 replies</span>
              {!improved && approve}
            </div>
          )}
        </>
      )}
    </>
  );
};

export default function PatternPreview() {
  return (
    <Comparison
      example={Queue}
      task="Approve Lea’s reply."
      before="Site totals come first. Approval is behind More."
      after="Read the reply and decide in one place. Member history is still available."
    />
  );
}
