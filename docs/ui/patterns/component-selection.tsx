import { Label } from "@vitnode/core/components/ui/label";
import {
  RadioGroup,
  RadioGroupItem,
} from "@vitnode/core/components/ui/radio-group";
import { useId, useState } from "react";

import type { Scenario } from "./comparison";

import { Comparison } from "./comparison";

const audiences = [
  ["Public", "Anyone can read the forum."],
  ["Members", "Everyone signed in can read the forum."],
  ["Private", "Only invited members can read the forum."],
] as const;

const Visibility = ({ improved }: Scenario) => {
  const id = useId();
  const [value, setValue] = useState("Public");
  const hint = audiences.find(([name]) => name === value)?.[1];
  return (
    <>
      {improved ? (
        <RadioGroup
          aria-label="Forum visibility"
          value={value}
          onValueChange={next => setValue(String(next))}
        >
          {audiences.map(([name, description]) => (
            <Label key={name} htmlFor={id + name} className="min-h-11 gap-3">
              <RadioGroupItem value={name} id={id + name} />
              <span>
                {name}
                <span className="text-muted-foreground block font-normal">
                  {description}
                </span>
              </span>
            </Label>
          ))}
        </RadioGroup>
      ) : (
        <>
          <Label htmlFor={id}>Forum visibility</Label>
          <select
            className="bg-background text-foreground border-border min-h-11 rounded-md border px-3 text-base"
            id={id}
            value={value}
            onChange={event => setValue(event.target.value)}
          >
            {audiences.map(([name]) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </>
      )}
      <div role="status">Selected audience · {hint}</div>
    </>
  );
};

export default function PatternPreview() {
  return (
    <Comparison
      example={Visibility}
      task="Give access to invited members only."
      before="You must select each audience to learn who gets access."
      after="Compare the consequences before choosing an audience."
    />
  );
}
