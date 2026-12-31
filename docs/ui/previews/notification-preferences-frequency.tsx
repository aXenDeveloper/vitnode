import {
  BellIcon,
  DeviceMobileIcon,
  EnvelopeIcon,
} from "@phosphor-icons/react/ssr";
import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import {
  NativeSelect,
  NativeSelectOption,
} from "@vitnode/core/components/ui/native-select";
import {
  NotificationPreferences,
  type NotificationPreferencesValue,
} from "@vitnode/core/components/ui/notification-preferences";
import React from "react";

const CHANNELS = [
  { icon: BellIcon, id: "app", label: "In the app" },
  { icon: DeviceMobileIcon, id: "push", label: "Push" },
  { icon: EnvelopeIcon, id: "email", label: "Email" },
];

const KINDS = [
  {
    description: "Someone starts a topic in a forum you follow.",
    id: "topics",
    label: "New topics",
  },
  {
    description: "Someone answers a topic you started.",
    id: "answers",
    label: "Answers",
  },
];

const NotificationPreferencesFrequencyPreview = () => {
  const [value, setValue] = React.useState<NotificationPreferencesValue>({
    answers: ["app", "push"],
    topics: ["app", "email"],
  });

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Trail reports</CardTitle>
      </CardHeader>
      <CardPanel>
        <NotificationPreferences
          channels={CHANNELS}
          kinds={KINDS.map(kind => ({
            ...kind,
            details: value[kind.id]?.includes("email") ? (
              <label className="text-muted-foreground flex w-fit items-center gap-2">
                Email
                <NativeSelect
                  aria-label={`Email frequency for ${kind.label}`}
                  defaultValue="daily"
                  size="sm"
                >
                  <NativeSelectOption value="now">
                    Right away
                  </NativeSelectOption>
                  <NativeSelectOption value="daily">
                    Daily digest
                  </NativeSelectOption>
                  <NativeSelectOption value="weekly">
                    Weekly digest
                  </NativeSelectOption>
                </NativeSelect>
              </label>
            ) : null,
          }))}
          label="Trail reports"
          notAvailableLabel="Not available"
          onValueChange={setValue}
          value={value}
        />
      </CardPanel>
    </Card>
  );
};

export default NotificationPreferencesFrequencyPreview;
