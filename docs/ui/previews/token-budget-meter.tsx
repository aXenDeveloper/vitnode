import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { Label } from "@vitnode/core/components/ui/label";
import { Textarea } from "@vitnode/core/components/ui/textarea";
import { TokenMeter } from "@vitnode/core/components/ui/token-budget";
import React from "react";

const LIMIT = 96;

const DRAFT =
  "Summarize this topic for a member who joined today. Start with the question, then list the three suggestions that got the most votes. Say which one the author accepted and why. Keep the names of tools exactly as people wrote them.";

const TokenBudgetMeter = () => {
  const [prompt, setPrompt] = React.useState(DRAFT);
  const tokens = Math.ceil(prompt.length / 4);
  const left = LIMIT - tokens;

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Topic summary</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Label htmlFor="token-meter-prompt">Prompt</Label>
        <Textarea
          aria-describedby="token-meter-hint"
          id="token-meter-prompt"
          maxRows={8}
          minRows={4}
          onChange={event => setPrompt(event.currentTarget.value)}
          value={prompt}
        />
        <TokenMeter
          alertAt={0.8}
          label="Input tokens"
          limit={LIMIT}
          value={tokens}
        />
      </CardContent>
      <CardFooter className="tabular-nums" id="token-meter-hint">
        {left < 0
          ? `About ${-left} tokens over the sample limit.`
          : `About ${left} tokens left of the sample limit.`}
      </CardFooter>
    </Card>
  );
};

export default TokenBudgetMeter;
