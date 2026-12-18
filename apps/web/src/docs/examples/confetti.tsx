import { Button } from '@vitnode/core/components/ui/button'
import { confetti } from '@vitnode/core/components/ui/confetti'
import { ConfettiIcon } from '@vitnode/core/icons/confetti'

export default function ConfettiExample() {
  return (
    <div className="not-prose flex items-center justify-center">
      <Button
        onClick={(event) => void confetti({ origin: event.currentTarget })}
      >
        <ConfettiIcon aria-hidden />
        Celebrate
      </Button>
    </div>
  )
}
