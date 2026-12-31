import { Card } from "@vitnode/core/components/ui/card";
import { TextSweep } from "@vitnode/core/components/ui/text-animation";

export default function TextAnimationSweepExample() {
  return (
    <Card className="not-prose flex w-full items-center justify-center p-6 sm:p-8">
      <TextSweep
        className="text-lg font-semibold tracking-tight sm:text-3xl"
        prefix="A home for your"
        words={["fans.", "players.", "customers."]}
      />
    </Card>
  );
}
