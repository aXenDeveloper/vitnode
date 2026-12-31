import { CheckIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@vitnode/core/components/ui/button";
import { useState } from "react";

import type { Scenario } from "./comparison";

import { Comparison } from "./comparison";

const plans = [
  { name: "Starter", seats: 2, price: 8 },
  { name: "Studio", seats: 10, price: 24 },
  { name: "Team", seats: 6, price: 16 },
];

const Plans = ({ improved }: Scenario) => {
  const [choice, setChoice] = useState("");
  return (
    <>
      <div
        className={
          improved ? "divide-border divide-y" : "grid gap-3 sm:grid-cols-3"
        }
      >
        {plans.map(({ name, seats, price }) => (
          <div
            key={name}
            className={
              improved
                ? "flex flex-wrap items-center gap-2 py-3"
                : "border-border flex flex-col items-start gap-3 rounded-lg border p-3"
            }
          >
            <strong className="min-w-16 flex-1">{name}</strong>
            <span className="min-w-16 tabular-nums">{seats} seats</span>
            <span className="min-w-14 tabular-nums">${price}/mo</span>
            <Button
              type="button"
              variant={choice === name ? "default" : "outline"}
              aria-pressed={choice === name}
              aria-label={"Pick " + name}
              onClick={() => setChoice(name)}
            >
              {choice === name ? (
                <CheckIcon aria-hidden />
              ) : (
                <PlusIcon aria-hidden />
              )}
              Pick
            </Button>
          </div>
        ))}
      </div>
      <div role="status">
        {!choice
          ? "Choose one plan."
          : choice === "Team"
            ? "Team fits six people at the lowest price."
            : choice === "Starter"
              ? "Starter is four seats short."
              : "Studio fits, but Team costs $8 less each month."}
      </div>
    </>
  );
};

export default function PatternPreview() {
  return (
    <Comparison
      example={Plans}
      task="Choose the cheapest plan for six people."
      before="Separate cards spread the values across the page. Compare them on a phone."
      after="Seats and monthly prices line up when space allows. Each choice stays beside its plan."
    />
  );
}
