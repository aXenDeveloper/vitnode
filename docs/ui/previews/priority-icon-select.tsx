import { Label } from "@vitnode/core/components/ui/label";
import { PriorityIcon } from "@vitnode/core/components/ui/priority-icon";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vitnode/core/components/ui/select";
import React from "react";

const PRIORITIES = [
  { hint: "Runs before everything else.", label: "High", value: "1" },
  { hint: "Runs in the order it was added.", label: "Normal", value: "0" },
  { hint: "Runs when nothing else is waiting.", label: "Low", value: "-1" },
];

const PriorityIconSelectPreview = () => {
  const [value, setValue] = React.useState("0");
  const hint = PRIORITIES.find(item => item.value === value)?.hint;

  return (
    <div className="not-prose flex w-full flex-col gap-2">
      <Label id="priority-icon-select-label">Newsletter priority</Label>
      <Select
        items={PRIORITIES}
        onValueChange={next => {
          if (typeof next === "string") setValue(next);
        }}
        value={value}
      >
        <SelectTrigger
          aria-describedby="priority-icon-select-hint"
          aria-labelledby="priority-icon-select-label"
          className="w-full"
        >
          <span className="flex items-center gap-2">
            <PriorityIcon priority={Number(value)} />
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          {PRIORITIES.map(item => (
            <SelectItem key={item.value} value={item.value}>
              <PriorityIcon priority={Number(item.value)} />
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p
        className="text-muted-foreground text-sm leading-relaxed"
        id="priority-icon-select-hint"
      >
        {hint}
      </p>
    </div>
  );
};

export default PriorityIconSelectPreview;
