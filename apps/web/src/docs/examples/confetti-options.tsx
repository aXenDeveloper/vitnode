import {
  ArrowUpLeftIcon,
  ArrowUpRightIcon,
  SparkleIcon,
} from '@phosphor-icons/react/ssr'
import { Button } from '@vitnode/core/components/ui/button'
import { confetti } from '@vitnode/core/components/ui/confetti'

export default function ConfettiOptionsExample() {
  return (
    <div className="not-prose flex flex-wrap items-center justify-center gap-3">
      <Button
        onClick={(event) =>
          void confetti({ angle: 135, origin: event.currentTarget, spread: 40 })
        }
        variant="outline"
      >
        <ArrowUpLeftIcon aria-hidden weight="duotone" />
        Left
      </Button>
      <Button
        onClick={(event) =>
          void confetti({
            colors: ['var(--primary)', 'var(--chart-2)'],
            count: 160,
            origin: event.currentTarget,
            power: 1.5,
            spread: 110,
          })
        }
        variant="outline"
      >
        <SparkleIcon aria-hidden weight="duotone" />
        Big pop
      </Button>
      <Button
        onClick={(event) =>
          void confetti({ angle: 45, origin: event.currentTarget, spread: 40 })
        }
        variant="outline"
      >
        <ArrowUpRightIcon aria-hidden weight="duotone" />
        Right
      </Button>
    </div>
  )
}
