import { LockIcon, PaperPlaneTiltIcon } from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'

export default function ButtonDisabled() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-3">
      <Button disabled variant="outline">
        <PaperPlaneTiltIcon aria-hidden weight="duotone" />
        No reason given
      </Button>
      <Button
        disabled
        disabledTooltip="You need the Publish permission"
        variant="outline"
      >
        <LockIcon aria-hidden weight="duotone" />
        Publish
      </Button>
    </div>
  )
}
