import { RoleFormat } from "@vitnode/core/components/role-format";
import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { SubscriptionList } from "@vitnode/core/components/ui/subscription-list";

const role = (id: number, name: string, color: string, prefix: string) => ({
  id,
  color,
  name: [{ languageCode: "en", name }],
  prefix,
});

const EVENT_HOST = role(7, "Event host", "#d97706", "icon:crown");
const MODERATOR = role(2, "Moderator", "#16a34a", "icon:shield");

const SubscriptionManagerRolesPreview = () => (
  <Card className="not-prose w-full max-w-md" variant="secondary">
    <CardHeader>
      <CardTitle render={<h3 />}>Temporary roles</CardTitle>
    </CardHeader>
    <CardPanel className="px-4">
      <SubscriptionList
        empty="No temporary roles"
        items={[
          {
            id: 41,
            name: <RoleFormat role={EVENT_HOST} />,
            badge: "Given by staff",
            startsAt: "2026-03-09T00:00:00Z",
            endsAt: "2026-03-18T00:00:00Z",
            schedule: "Ends March 18, in 2 days",
            outcome: (
              <>
                Then: <RoleFormat role={MODERATOR} />
              </>
            ),
          },
          {
            id: 38,
            name: "Beta tester",
            badge: "Promotion",
            startsAt: "2026-03-10T00:00:00Z",
            endsAt: "2026-05-09T00:00:00Z",
            schedule: "Ends May 9, in 2 months",
            outcome: "This role is removed when it ends.",
          },
        ]}
        now={new Date("2026-03-16T00:00:00Z")}
      />
    </CardPanel>
  </Card>
);

export default SubscriptionManagerRolesPreview;
