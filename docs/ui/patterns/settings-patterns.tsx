import { Label } from "@vitnode/core/components/ui/label";
import { Switch } from "@vitnode/core/components/ui/switch";
import { useId, useState } from "react";

import type { Scenario } from "./comparison";

import { Comparison } from "./comparison";

const Settings = ({ improved }: Scenario) => {
  const id = useId();
  const [enabled, setEnabled] = useState(false);
  const [days, setDays] = useState("30");
  const [count, setCount] = useState(true);
  const [approval, setApproval] = useState(false);
  const duration = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Label htmlFor={id}>Days without a reply</Label>
      <select
        className="bg-background text-foreground border-border min-h-11 rounded-md border px-3 text-base"
        id={id}
        value={days}
        onChange={event => setDays(event.target.value)}
      >
        {[7, 30, 90, 365].map(day => (
          <option key={day}>{day}</option>
        ))}
      </select>
    </div>
  );
  return (
    <>
      {improved && <strong>Moderation</strong>}
      <Label className="min-h-11 justify-between" htmlFor={id + "close"}>
        Close inactive topics
        <Switch
          id={id + "close"}
          checked={enabled}
          onCheckedChange={setEnabled}
        />
      </Label>
      {improved && enabled && duration}
      <Label className="min-h-11 justify-between" htmlFor={id + "review"}>
        Review new topics
        <Switch
          id={id + "review"}
          checked={approval}
          onCheckedChange={setApproval}
        />
      </Label>
      {improved && (
        <strong className="border-border border-t pt-4">Member profiles</strong>
      )}
      <Label className="min-h-11 justify-between" htmlFor={id + "count"}>
        Count posts on profiles
        <Switch id={id + "count"} checked={count} onCheckedChange={setCount} />
      </Label>
      {!improved && duration}
      <div role="status">
        {enabled
          ? "Topics close after " + days + " days without a reply."
          : "Topics stay open."}
      </div>
    </>
  );
};

export default function PatternPreview() {
  return (
    <Comparison
      example={Settings}
      task="Close topics after 90 days of inactivity. Then turn closing off."
      before="The interval stays editable even when it has no effect."
      after="The interval belongs to its switch. Turning it off disables the rule and preserves the draft interval."
    />
  );
}
