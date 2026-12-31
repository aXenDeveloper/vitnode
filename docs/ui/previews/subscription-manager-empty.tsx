import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { SubscriptionList } from "@vitnode/core/components/ui/subscription-list";

const SubscriptionManagerEmptyPreview = () => (
  <Card className="not-prose w-full max-w-md" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Your plans</CardTitle>
    </CardHeader>
    <CardPanel>
      <SubscriptionList
        empty="You don’t have an active plan. Plans you join appear here."
        items={[]}
        now={new Date("2026-03-16T00:00:00Z")}
      />
    </CardPanel>
  </Card>
);

export default SubscriptionManagerEmptyPreview;
