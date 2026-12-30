import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { CronBuilder } from "@vitnode/core/components/ui/cron-builder";
import { RouteMessages } from "@vitnode/core/tanstack/i18n";

const CronBuilderMonthlyPreview = () => (
  <Card className="not-prose w-full max-w-md" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Storage report</CardTitle>
    </CardHeader>
    <CardContent>
      <RouteMessages inherit namespaces={["admin.advanced.cron"]}>
        <CronBuilder defaultValue="0 6 31 * *" timeZone="UTC" />
      </RouteMessages>
    </CardContent>
  </Card>
);

export default CronBuilderMonthlyPreview;
