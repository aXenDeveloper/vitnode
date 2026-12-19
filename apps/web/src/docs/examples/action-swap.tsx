import {
  BellRingingIcon,
  BellSlashIcon,
  ListIcon,
  PauseIcon,
  PlayIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react/ssr'
import { ActionSwapButton } from '@vitnode/core/components/ui/action-swap'
import { Card } from '@vitnode/core/components/ui/card'

export default function ActionSwapExample() {
  return (
    <Card className="not-prose flex w-full flex-row flex-wrap items-center justify-center gap-4 p-8">
      <ActionSwapButton
        items={[
          {
            id: 'play',
            icon: <PlayIcon aria-hidden weight="duotone" />,
            label: 'Play',
          },
          {
            id: 'pause',
            icon: <PauseIcon aria-hidden weight="duotone" />,
            label: 'Pause',
          },
        ]}
      />
      <ActionSwapButton
        items={[
          {
            id: 'watch',
            icon: <BellRingingIcon aria-hidden weight="duotone" />,
            label: 'Watch thread',
          },
          {
            id: 'mute',
            icon: <BellSlashIcon aria-hidden weight="duotone" />,
            label: 'Muted',
          },
        ]}
        variant="outline"
      />
      <ActionSwapButton
        aria-label="Show as grid"
        items={[
          {
            ariaLabel: 'Show as grid',
            id: 'list',
            icon: <ListIcon aria-hidden weight="duotone" />,
            label: 'List',
          },
          {
            ariaLabel: 'Show as list',
            id: 'grid',
            icon: <SquaresFourIcon aria-hidden weight="duotone" />,
            label: 'Grid',
          },
        ]}
        size="icon"
        variant="ghost"
      />
    </Card>
  )
}
