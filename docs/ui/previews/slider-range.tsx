import { Label } from "@vitnode/core/components/ui/label";
import { Slider } from "@vitnode/core/components/ui/slider";
import React from "react";

export default function SliderRangeExample() {
  const id = React.useId();

  return (
    <div className="not-prose flex w-full max-w-sm flex-col gap-6">
      <Label id={id}>Price</Label>
      <Slider
        aria-labelledby={id}
        defaultValue={[20, 80]}
        format={{
          style: "currency",
          currency: "USD",
          maximumFractionDigits: 0,
        }}
        minStepsBetweenValues={10}
        showValue
        step={5}
      />
    </div>
  );
}
