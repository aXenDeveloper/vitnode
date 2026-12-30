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

const SpendBreakdownFeatures = () => (
  <Card className="not-prose w-full" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 id="march-spending" />}>
        March AI spending
      </CardTitle>
    </CardHeader>
    <CardContent>
      <SpendBreakdown
        aria-labelledby="march-spending"
        caption="1 – 31 March"
        emptyLabel="No usage recorded"
        formatter={usd}
        items={[
          { label: "Summaries", value: 18.4 },
          { label: "Translations", value: 12.75 },
          { label: "Semantic search", value: 6.2 },
          { label: "Tag suggestions", value: 2.15 },
        ]}
      />
    </CardContent>
    <CardFooter>Sample amounts. Select a feature to see its share.</CardFooter>
  </Card>
);

export default SpendBreakdownFeatures;
