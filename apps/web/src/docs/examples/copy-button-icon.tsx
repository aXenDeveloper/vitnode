import { Card } from '@vitnode/core/components/ui/card'
import { CopyButton } from '@vitnode/core/components/ui/copy-button'

export default function CopyButtonIconExample() {
  return (
    <Card className="not-prose flex w-full flex-row flex-wrap items-center justify-center gap-4 p-8">
      <CopyButton animation="icon" content="Hello from VitNode!" />
      <CopyButton
        animation="icon"
        content="Hello from VitNode!"
        variant="ghost"
      />
    </Card>
  )
}
