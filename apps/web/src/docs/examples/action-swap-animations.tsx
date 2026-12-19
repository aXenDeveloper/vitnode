import { CheckIcon, PaperPlaneTiltIcon } from '@phosphor-icons/react/ssr'
import {
  type ActionSwapAnimation,
  ActionSwapButton,
} from '@vitnode/core/components/ui/action-swap'
import { Card } from '@vitnode/core/components/ui/card'

const animations: ActionSwapAnimation[] = ['blur', 'roll', 'cascade', 'morph']

export default function ActionSwapAnimationsExample() {
  return (
    <Card className="not-prose flex w-full flex-row flex-wrap items-center justify-center gap-6 p-8">
      {animations.map((animation) => (
        <div className="flex flex-col items-center gap-2" key={animation}>
          <ActionSwapButton
            animation={animation}
            items={[
              {
                id: 'send',
                icon: <PaperPlaneTiltIcon aria-hidden weight="duotone" />,
                label: 'Send invite',
              },
              {
                id: 'sent',
                icon: <CheckIcon aria-hidden weight="duotone" />,
                label: 'Sent',
              },
            ]}
            variant="outline"
          />
          <code className="text-muted-foreground font-mono text-xs">
            {animation}
          </code>
        </div>
      ))}
    </Card>
  )
}
