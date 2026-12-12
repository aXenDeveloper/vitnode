import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { Card } from '@vitnode/core/components/ui/card'
import {
  BellOffIcon,
  BellRingIcon,
  LayoutGridIcon,
  ListIcon,
  PauseIcon,
  PlayIcon,
} from 'lucide-react'

export default function ActionSwapExample() {
  return (
    <Card className="not-prose flex w-full flex-row flex-wrap items-center justify-center gap-4 p-8">
      <ActionSwapButton
        items={[
          { id: 'play', icon: <PlayIcon />, label: 'Play' },
          { id: 'pause', icon: <PauseIcon />, label: 'Pause' },
        ]}
      />
      <ActionSwapButton
        items={[
          { id: 'watch', icon: <BellRingIcon />, label: 'Watch thread' },
          { id: 'mute', icon: <BellOffIcon />, label: 'Muted' },
        ]}
        variant="outline"
      />
      <ActionSwapButton
        aria-label="Show as grid"
        items={[
          {
            ariaLabel: 'Show as grid',
            id: 'list',
            icon: <ListIcon />,
            label: 'List',
          },
          {
            ariaLabel: 'Show as list',
            id: 'grid',
            icon: <LayoutGridIcon />,
            label: 'Grid',
          },
        ]}
        size="icon"
        variant="ghost"
      />
    </Card>
  )
}
