import { Card } from '@vitnode/core/components/ui/card'
import { CopyButton } from '@vitnode/core/components/ui/copy-button'

const installCommand = 'pnpm create vitnode-app@canary'

export default function CopyButtonExample() {
  return (
    <Card className="not-prose flex w-full flex-col items-center gap-6 p-8">
      <div className="flex flex-wrap items-center justify-center gap-4">
        <CopyButton content="Hello from VitNode!" />
        <CopyButton content="Hello from VitNode!" variant="default" />
        <CopyButton
          aria-label="Copy greeting"
          content="Hello from VitNode!"
          size="icon"
        />
        <CopyButton
          content="Hello from VitNode!"
          size="sm"
          variant="secondary"
        />
      </div>

      <div className="bg-muted flex w-full items-center gap-2 rounded-md border py-1 ps-3 pe-1">
        <code className="text-foreground min-w-0 flex-1 truncate font-mono text-sm">
          {installCommand}
        </code>
        <CopyButton
          aria-label="Copy install command"
          content={installCommand}
          size="icon-sm"
          variant="ghost"
        />
      </div>
    </Card>
  )
}
