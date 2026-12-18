import { PushPinIcon } from '@phosphor-icons/react/ssr'
import { Toggle } from '@vitnode/core/components/ui/toggle'

export default function ToggleOutline() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-4">
      <Toggle aria-label="Pin topic" defaultPressed>
        <PushPinIcon aria-hidden weight="duotone" />
      </Toggle>
      <Toggle aria-label="Pin topic" defaultPressed variant="outline">
        <PushPinIcon aria-hidden weight="duotone" />
      </Toggle>
    </div>
  )
}
