import { GlobeHemisphereWestIcon } from "@phosphor-icons/react/ssr";
import {
  Card,
  CardFooter,
  CardHeader,
  CardIcon,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { TimeZonePicker } from "@vitnode/core/components/ui/time-zone-picker";
import React from "react";

const TimeZonePickerPreview = () => {
  const [zone, setZone] = React.useState("");

  return (
    <Card className="not-prose w-full max-w-sm" variant="secondary">
      <CardHeader>
        <CardIcon>
          <GlobeHemisphereWestIcon aria-hidden weight="duotone" />
        </CardIcon>
        <CardTitle render={<h3 />}>Digest time zone</CardTitle>
      </CardHeader>
      <CardPanel>
        <TimeZonePicker
          aria-label="Digest time zone"
          inline
          onChange={setZone}
          value={zone}
        />
      </CardPanel>
      <CardFooter role="status">
        {zone ? (
          <span>
            Saved as <code>{zone}</code>
          </span>
        ) : (
          "Choose where the daily digest counts its hours."
        )}
      </CardFooter>
    </Card>
  );
};

export default TimeZonePickerPreview;
