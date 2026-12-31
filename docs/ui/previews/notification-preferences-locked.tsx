import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  NotificationPreferences,
  type NotificationPreferencesValue,
} from "@vitnode/core/components/ui/notification-preferences";
import React from "react";

const CHANNELS = [
  { id: "app", label: "In the app" },
  { id: "email", label: "Email" },
];

const KINDS = [
  {
    description: "Someone signs in on a device you haven’t used before.",
    group: "Security",
    id: "sign-in",
    label: "New sign-in",
    locked: "Security alerts are always on.",
  },
  {
    channels: ["app"],
    description: "Someone reacts to something you wrote.",
    group: "Social",
    id: "reactions",
    label: "Reactions",
  },
  {
    description: "Someone starts following you.",
    group: "Social",
    id: "followers",
    label: "New followers",
  },
];

const NotificationPreferencesLockedPreview = () => {
  const [value, setValue] = React.useState<NotificationPreferencesValue>({
    followers: ["app"],
    reactions: ["app"],
    "sign-in": ["app", "email"],
  });

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Notification types</CardTitle>
      </CardHeader>
      <CardPanel>
        <NotificationPreferences
          channels={CHANNELS}
          kinds={KINDS}
          label="Notification types"
          notAvailableLabel="Not available"
          onValueChange={setValue}
          value={value}
        />
      </CardPanel>
    </Card>
  );
};

export default NotificationPreferencesLockedPreview;
