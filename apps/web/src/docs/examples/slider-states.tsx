import { Label } from '@vitnode/core/components/ui/label'
import { Slider } from '@vitnode/core/components/ui/slider'
import React from 'react'

export default function SliderStatesExample() {
  const id = React.useId()

  return (
    <div className="not-prose flex w-full max-w-sm items-center justify-between gap-8">
      <div className="flex flex-1 flex-col gap-8">
        <div className="flex flex-col gap-3">
          <Label id={`${id}-steps`}>Rating</Label>
          <Slider
            aria-labelledby={`${id}-steps`}
            defaultValue={3}
            max={5}
            min={1}
            showValue
            step={1}
          />
        </div>
        <div className="flex flex-col gap-3">
          <Label id={`${id}-disabled`}>Locked by admin</Label>
          <Slider
            aria-labelledby={`${id}-disabled`}
            defaultValue={60}
            disabled
          />
        </div>
      </div>
      <div className="h-40">
        <Slider
          aria-label="Brightness"
          defaultValue={70}
          orientation="vertical"
          showValue
        />
      </div>
    </div>
  )
}
