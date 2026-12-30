import {
  Card,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { UsageMeter } from "@vitnode/core/components/ui/usage-meter";

const UsageMeterPlanPreview = () => (
  <Card className="not-prose w-full max-w-md" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Community plan</CardTitle>
      <CardDescription>Usage from March 1 to March 31</CardDescription>
    </CardHeader>
    <CardPanel>
      <UsageMeter
        className="p-4"
        description="7,600 emails left."
        label="Emails"
        limit={10_000}
        limitText="of 10,000"
        size="sm"
        value={2400}
        valueText="2,400 of 10,000 emails sent"
      />
      <UsageMeter
        className="p-4"
        description="New automatic translations start again on April 1."
        label="Automatic translations"
        limit={500}
        limitText="of 500"
        size="sm"
        tone="critical"
        value={520}
        valueText="520 of 500 translations used"
      />
      <UsageMeter
        className="p-4"
        description="1,284 members have joined so far."
        label="Members"
        limit={null}
        size="sm"
        value={1284}
        valueText="Unlimited"
      />
      <UsageMeter
        className="p-4"
        description="Available on the Business plan."
        label="Custom domains"
        limit={0}
        size="sm"
        value={0}
        valueText="Not included"
      />
    </CardPanel>
  </Card>
);

export default UsageMeterPlanPreview;
