import {
  Card,
  CardAction,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  NotificationPreferences,
  type NotificationPreferencesValue,
} from "@vitnode/core/components/ui/notification-preferences";
import { SaveStatus } from "@vitnode/core/components/ui/save-status";
import { SlidingNumber } from "@vitnode/core/components/ui/sliding-number";
import React from "react";

const CHANNELS = [
  { id: "push", label: "Push" },
  { id: "email", label: "Email" },
];

const KINDS = [
  { count: 18, id: "replies", label: "Replies to you", personal: true },
  { count: 7, id: "mentions", label: "Mentions", personal: true },
  { count: 5, id: "messages", label: "Private messages", personal: true },
  { count: 2, id: "reviews", label: "Reviewed posts", personal: true },
  { count: 41, id: "topics", label: "New topics in Trail reports" },
  { count: 25, id: "events", label: "Events near you" },
];

const SAVED: NotificationPreferencesValue = {
  events: [],
  mentions: ["push", "email"],
  messages: ["push"],
  replies: ["push", "email"],
  reviews: ["email"],
  topics: ["push", "email"],
};

const NotificationPreferencesPreview = () => {
  const [value, setValue] = React.useState(SAVED);
  const [state, setState] = React.useState<"saved" | "saving">("saved");
  const timer = React.useRef<number | undefined>(undefined);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Notifications</CardTitle>
        <CardAction>
          <SaveStatus
            labels={{ saved: "Saved", saving: "Saving" }}
            state={state}
          />
        </CardAction>
      </CardHeader>
      <CardPanel>
        <NotificationPreferences
          channels={CHANNELS}
          kinds={KINDS}
          label="Notifications"
          notAvailableLabel="Not available"
          onValueChange={next => {
            setValue(next);
            // Stands in for the request that saves the choices.
            setState("saving");
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setState("saved"), 900);
          }}
          personalLabel="Only what’s about me"
          summary={{
            description: reached => (
              <>
                That’s about <SlidingNumber value={Math.round(reached / 7)} /> a
                day.
              </>
            ),
            total: total => `of ${total} last week`,
          }}
          value={value}
        />
      </CardPanel>
    </Card>
  );
};

export default NotificationPreferencesPreview;
