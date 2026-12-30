import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { CostEstimate } from "@vitnode/core/components/ui/cost-estimate";

const ESTIMATES = [
  {
    amount: null,
    description: "Add a price for this model to see an estimate.",
    name: "Sample preview model",
    tokens: 2_000,
  },
  {
    amount: 0,
    description: "Runs on your own hardware.",
    name: "Sample local model",
    tokens: 2_000,
  },
  {
    amount: 0.0000004,
    description: "8 tokens at a sample rate of $0.05 per million.",
    name: "Sample embedding model",
    tokens: 8,
  },
];

const CostEstimateStates = () => (
  <div className="not-prose flex w-full flex-col gap-3">
    {ESTIMATES.map(({ amount, description, name, tokens }) => (
      <Card key={name} variant="secondary">
        <CardHeader>
          <CardTitle render={<h3 />}>{name}</CardTitle>
        </CardHeader>
        <CardContent>
          <CostEstimate
            amount={amount}
            description={description}
            labels={{ cost: "Cost", tokens: "Tokens", unavailable: "No price" }}
            tokens={tokens}
          />
        </CardContent>
      </Card>
    ))}
  </div>
);

export default CostEstimateStates;
