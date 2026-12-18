import { ShareNetworkIcon } from '@phosphor-icons/react/ssr'
import { SharePopover } from '@vitnode/core/components/share-popover'
import { Button } from '@vitnode/core/components/ui/button'
import { Card } from '@vitnode/core/components/ui/card'

export default function SharePopoverExample() {
  return (
    <Card className="not-prose flex w-full items-center justify-center p-8">
      <SharePopover
        description="Share Popover docs"
        title="Share Popover - VitNode"
        url="/docs/ui/share-popover"
      >
        <Button variant="outline">
          <ShareNetworkIcon aria-hidden="true" weight="duotone" />
          Share
        </Button>
      </SharePopover>
    </Card>
  )
}
