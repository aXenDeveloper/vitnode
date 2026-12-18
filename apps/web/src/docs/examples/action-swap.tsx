import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { Card } from '@vitnode/core/components/ui/card'
import { BellRingingIcon } from '@vitnode/core/icons/bell-ringing'
import { BellSlashIcon } from '@vitnode/core/icons/bell-slash'
import { ListIcon } from '@vitnode/core/icons/list'
import { PauseIcon } from '@vitnode/core/icons/pause'
import { PlayIcon } from '@vitnode/core/icons/play'
import { SquaresFourIcon } from '@vitnode/core/icons/squares-four'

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
          { id: 'watch', icon: <BellRingingIcon />, label: 'Watch thread' },
          { id: 'mute', icon: <BellSlashIcon />, label: 'Muted' },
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
            icon: <SquaresFourIcon />,
            label: 'Grid',
          },
        ]}
        size="icon"
        variant="ghost"
      />
    </Card>
  )
}
