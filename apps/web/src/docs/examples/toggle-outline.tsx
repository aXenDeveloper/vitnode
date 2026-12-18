import { Toggle } from '@vitnode/core/components/ui/toggle'
import { PushPinIcon } from '@vitnode/core/icons/push-pin'

export default function ToggleOutline() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-4">
      <Toggle aria-label="Pin topic" defaultPressed>
        <PushPinIcon />
      </Toggle>
      <Toggle aria-label="Pin topic" defaultPressed variant="outline">
        <PushPinIcon />
      </Toggle>
    </div>
  )
}
