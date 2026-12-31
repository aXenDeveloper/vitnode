import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@vitnode/core/components/ui/field";
import { TimeZonePicker } from "@vitnode/core/components/ui/time-zone-picker";
import React from "react";

const TimeZonePickerAutomaticPreview = () => {
  const id = React.useId();
  const [zone, setZone] = React.useState("auto");

  return (
    <Field className="not-prose w-full max-w-sm">
      <FieldLabel htmlFor={id}>Time zone</FieldLabel>
      <TimeZonePicker
        aria-describedby={`${id}-value`}
        autoLabel="Same as this device"
        id={id}
        onChange={setZone}
        value={zone}
      />
      <FieldDescription aria-live="polite" id={`${id}-value`}>
        Saved value: <code>{zone}</code>
      </FieldDescription>
    </Field>
  );
};

export default TimeZonePickerAutomaticPreview;
