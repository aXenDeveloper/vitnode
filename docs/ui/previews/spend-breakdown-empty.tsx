import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { SpendBreakdown } from "@vitnode/core/components/ui/spend-breakdown";

const usd = new Intl.NumberFormat("en-US", {
  currency: "USD",
  style: "currency",
});

const SpendBreakdownEmpty = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>April AI spending</CardTitle>
    </CardHeader>
    <CardContent>
      <SpendBreakdown
        emptyLabel="No AI requests in April yet"
        formatter={usd}
        items={[]}
      />
    </CardContent>
    <CardFooter>Costs appear here after the first request.</CardFooter>
  </Card>
);

export default SpendBreakdownEmpty;
