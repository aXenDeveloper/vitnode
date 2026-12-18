import { LockIcon } from '@phosphor-icons/react/ssr'
import { Toggle } from '@vitnode/core/components/ui/toggle'

export default function ToggleDisabled() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-3">
      <Toggle disabled variant="outline">
        <LockIcon aria-hidden data-icon="inline-start" weight="duotone" />
        Lock topic
      </Toggle>
      <Toggle defaultPressed disabled variant="outline">
        <LockIcon aria-hidden data-icon="inline-start" weight="duotone" />
        Locked
      </Toggle>
    </div>
  )
}
